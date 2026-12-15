import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { ALL_CATEGORY_IDS, AUDIT_MODES } from '../config/categories.js';
import { USER_ROLES } from '../auth/authService.js';
import { canAccessResource, createAuthMiddleware } from '../auth/authMiddleware.js';
import { auditStore as defaultAuditStore } from '../storage/auditStore.js';
import { AuditJobQueue } from '../jobs/jobQueue.js';
import { AuditOrchestrator } from '../orchestrator/auditOrchestrator.js';
import { compareAudits } from '../scoring/scoringEngine.js';
import {
  exportAuditAsCsv,
  exportAuditAsHtml,
  exportAuditAsJson
} from '../reports/reportGenerator.js';
import { validatePublicTargetUrl } from '../security/ssrfGuard.js';
import { validateSafeGitRepoUrl } from '../ingestion/repoIngestor.js';
import { runWebsiteDiscoveryEngine } from '../engines/websiteDiscoveryEngine.js';
import { runRepoIngestionEngine } from '../ingestion/repoIngestor.js';
import { runCodeQualityEngine } from '../engines/codeQualityEngine.js';
import { runSecurityEngine } from '../engines/securityEngine.js';
import { runApiTestingEngine } from '../engines/apiTestingEngine.js';
import { runDatabaseAuditEngine } from '../engines/databaseAuditEngine.js';
import { runPerformanceEngine } from '../engines/performanceEngine.js';
import { runAccessibilitySeoEngine } from '../engines/accessibilitySeoEngine.js';
import { runLoadTestingEngine } from '../engines/loadTestingEngine.js';
import { runAiReviewEngine } from '../engines/aiReviewEngine.js';
import { generateStructuredAgentResponse } from '../../services/geminiService.js';
import { keyManager as defaultKeyManager } from '../../services/keyManager.js';
import { resolveAccountId } from '../../routes/aiConfigRoutes.js';

const RUN_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const createAuditSchema = z.object({
  projectName: z.string().trim().min(1).max(120).optional(),
  mode: z.enum([AUDIT_MODES.LIVE_WEBSITE, AUDIT_MODES.SOURCE_CODE, AUDIT_MODES.FULL_PRODUCTION]),
  targetUrl: z.string().trim().max(500).optional().default(''),
  repoUrl: z.string().trim().max(500).optional().default(''),
  zipBase64: z.string().max(15 * 1024 * 1024).optional(),
  selectedCategories: z.array(z.enum(ALL_CATEGORY_IDS)).optional(),
  sync: z.boolean().optional().default(false),
  options: z
    .object({
      activeSecurityAuthorized: z.boolean().optional().default(false),
      includeAiReview: z.boolean().optional().default(true),
      loadTest: z
        .object({
          enabled: z.boolean().optional().default(false),
          authorizedConfirmed: z.boolean().optional().default(false),
          profile: z.enum(['BASELINE', 'NORMAL', 'STRESS', 'SPIKE', 'SOAK']).optional().default('BASELINE'),
          virtualUsers: z.coerce.number().int().min(1).max(35).optional(),
          durationSeconds: z.coerce.number().int().min(1).max(20).optional(),
          requestDelayMs: z.coerce.number().int().min(10).max(1000).optional()
        })
        .optional()
    })
    .optional()
    .default({})
});

function summarizeRun(run) {
  return {
    id: run.id,
    projectId: run.projectId,
    projectName: run.projectName,
    ownerId: run.ownerId,
    mode: run.mode,
    targetUrl: run.targetUrl,
    status: run.status,
    techStack: run.techStack || [],
    selectedCategories: run.selectedCategories || [],
    scopeSignature: run.scopeSignature || '',
    verifiedScore: run.scoreReport?.verifiedScore ?? null,
    grade: run.scoreReport?.grade || 'INSUFFICIENT EVIDENCE',
    assessmentCoveragePct: run.scoreReport?.assessmentCoveragePct ?? 0,
    criticalSecurityAlert: Boolean(run.scoreReport?.criticalSecurityAlert),
    progress: run.progress,
    createdAt: run.createdAt,
    completedAt: run.completedAt
  };
}

export function createAuditRouter({
  store = defaultAuditStore,
  authService,
  keyManager = defaultKeyManager,
  llmGenerate = generateStructuredAgentResponse,
  jobQueue = null,
  customEngines = {}
} = {}) {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(authService);
  const queue = jobQueue || new AuditJobQueue({ store, concurrency: 2 });

  const buildOrchestrator = (includeAi) =>
    new AuditOrchestrator({
      engines: {
        websiteDiscovery: runWebsiteDiscoveryEngine,
        repoIngestor: runRepoIngestionEngine,
        security: runSecurityEngine,
        apiTesting: runApiTestingEngine,
        database: runDatabaseAuditEngine,
        codeQuality: runCodeQualityEngine,
        performance: runPerformanceEngine,
        accessibilitySeo: runAccessibilitySeoEngine,
        loadTesting: runLoadTestingEngine,
        ...(includeAi
          ? {
              aiReview: (ctx) => runAiReviewEngine(ctx, { llmGenerate, keyManager })
            }
          : {}),
        ...customEngines
      }
    });

  router.post(
    '/audits',
    requireAuth,
    requireRole(USER_ROLES.ADMIN, USER_ROLES.AUDITOR),
    async (req, res, next) => {
      try {
        const parsed = createAuditSchema.parse(req.body);
        const needsUrl =
          parsed.mode === AUDIT_MODES.LIVE_WEBSITE ||
          parsed.mode === AUDIT_MODES.FULL_PRODUCTION;
        const needsSource =
          parsed.mode === AUDIT_MODES.SOURCE_CODE ||
          parsed.mode === AUDIT_MODES.FULL_PRODUCTION;

        if (needsUrl && !parsed.targetUrl) {
          return res.status(400).json({
            error: 'A public Target Website URL is required for Live Website or Full Production audits.',
            code: 'TARGET_URL_REQUIRED'
          });
        }
        if (needsSource && !parsed.repoUrl && !parsed.zipBase64) {
          return res.status(400).json({
            error: 'A Git repository URL or ZIP archive upload is required for Source Code or Full Production audits.',
            code: 'REPO_SOURCE_REQUIRED'
          });
        }

        // Strict SSRF check upfront before accepting job
        if (parsed.targetUrl) {
          await validatePublicTargetUrl(parsed.targetUrl, {
            allowPrivateTargets: Boolean(customEngines._allowPrivateTargetsForTests)
          });
        }
        if (parsed.repoUrl) {
          await validateSafeGitRepoUrl(parsed.repoUrl);
        }

        const runId = uuidv4();
        const now = new Date().toISOString();
        const selectedCategories = parsed.selectedCategories?.length
          ? parsed.selectedCategories
          : ALL_CATEGORY_IDS;

        const project = await store.upsertProject({
          ownerId: req.user.id,
          name: parsed.projectName || parsed.targetUrl || parsed.repoUrl || 'Uploaded Archive',
          targetUrl: parsed.targetUrl,
          repoUrl: parsed.repoUrl
        });

        const repoSource = parsed.zipBase64
          ? { type: 'zipBuffer', base64: parsed.zipBase64 }
          : parsed.repoUrl
            ? { type: 'gitUrl', repoUrl: parsed.repoUrl }
            : null;

        const initialRun = {
          id: runId,
          projectId: project.id,
          projectName: project.name,
          ownerId: req.user.id,
          mode: parsed.mode,
          targetUrl: parsed.targetUrl,
          repoSource: repoSource
            ? { type: repoSource.type, repoUrl: parsed.repoUrl || undefined }
            : null,
          selectedCategories,
          scopeSignature: `${parsed.mode}:${[...selectedCategories].sort().join(',')}`,
          status: 'queued',
          options: {
            ...parsed.options,
            allowPrivateTargets: Boolean(customEngines._allowPrivateTargetsForTests)
          },
          techStack: [],
          endpoints: [],
          progress: { currentPhase: 'Queued', phasesCompleted: 0, totalPhases: 1 },
          createdAt: now,
          completedAt: null
        };

        await store.saveRun(initialRun);
        await store.appendSecurityLog({
          actorId: req.user.id,
          action: 'AUDIT_CREATED',
          target: parsed.targetUrl || parsed.repoUrl || 'zip-upload',
          metadata: { runId, mode: parsed.mode }
        });

        const runtimeRecord = { ...initialRun, repoSource };
        const orchestrator = buildOrchestrator(parsed.options?.includeAiReview !== false);
        const userId = resolveAccountId(req);

        if (parsed.sync) {
          const completed = await orchestrator.runAudit({
            runRecord: runtimeRecord,
            store,
            llmContext: { userId }
          });
          return res.status(200).json({ runId, run: completed });
        }

        await queue.enqueue(runId, ({ signal }) =>
          orchestrator.runAudit({
            runRecord: runtimeRecord,
            store,
            signal,
            llmContext: { userId }
          })
        );

        return res.status(202).json({ runId, status: 'queued', run: summarizeRun(initialRun) });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/audits', requireAuth, async (req, res, next) => {
    try {
      const runs = await store.listRuns({
        ownerId: req.user.id,
        isAdmin: req.user.role === USER_ROLES.ADMIN
      });
      res.json({ audits: runs.map(summarizeRun) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audits/compare', requireAuth, async (req, res, next) => {
    try {
      const { previousId, currentId } = req.query;
      if (!RUN_ID_RE.test(String(previousId || '')) || !RUN_ID_RE.test(String(currentId || ''))) {
        return res.status(400).json({ error: 'Valid previousId and currentId query params are required.', code: 'VALIDATION_ERROR' });
      }
      const [prev, curr] = await Promise.all([store.getRun(previousId), store.getRun(currentId)]);
      if (!prev || !curr) {
        return res.status(404).json({ error: 'One or both audit runs not found.', code: 'NOT_FOUND' });
      }
      if (!canAccessResource(req.user, prev.ownerId) || !canAccessResource(req.user, curr.ownerId)) {
        return res.status(403).json({ error: 'Access denied to one or more audit runs.', code: 'FORBIDDEN' });
      }
      res.json({ comparison: compareAudits(prev, curr) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audits/security-logs', requireAuth, async (req, res, next) => {
    try {
      const logs = await store.listSecurityLogs({
        actorId: req.user.id,
        isAdmin: req.user.role === USER_ROLES.ADMIN
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audits/:id', requireAuth, async (req, res, next) => {
    try {
      if (!RUN_ID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid audit ID format.', code: 'VALIDATION_ERROR' });
      }
      const run = await store.getRun(req.params.id);
      if (!run) {
        return res.status(404).json({ error: 'Audit run not found.', code: 'NOT_FOUND' });
      }
      if (!canAccessResource(req.user, run.ownerId)) {
        return res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
      }
      res.json({ run });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/audits/:id/cancel',
    requireAuth,
    requireRole(USER_ROLES.ADMIN, USER_ROLES.AUDITOR),
    async (req, res, next) => {
      try {
        if (!RUN_ID_RE.test(req.params.id)) {
          return res.status(400).json({ error: 'Invalid audit ID format.', code: 'VALIDATION_ERROR' });
        }
        const run = await store.getRun(req.params.id);
        if (!run) return res.status(404).json({ error: 'Audit run not found.', code: 'NOT_FOUND' });
        if (!canAccessResource(req.user, run.ownerId)) {
          return res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
        }
        const cancelled = await queue.cancel(req.params.id);
        await store.appendSecurityLog({
          actorId: req.user.id,
          action: 'AUDIT_CANCELLED',
          target: req.params.id
        });
        res.json({ cancelled, id: req.params.id });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/audits/:id/export', requireAuth, async (req, res, next) => {
    try {
      if (!RUN_ID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid audit ID format.', code: 'VALIDATION_ERROR' });
      }
      const run = await store.getRun(req.params.id);
      if (!run) return res.status(404).json({ error: 'Audit run not found.', code: 'NOT_FOUND' });
      if (!canAccessResource(req.user, run.ownerId)) {
        return res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
      }

      const format = String(req.query.format || 'json').toLowerCase();
      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="trio-audit-${run.id}.csv"`);
        return res.send(exportAuditAsCsv(run));
      }
      if (format === 'html') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="trio-audit-${run.id}.html"`);
        return res.send(exportAuditAsHtml(run));
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="trio-audit-${run.id}.json"`);
      return res.send(exportAuditAsJson(run));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
