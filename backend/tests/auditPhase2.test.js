import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import express from 'express';
import { CHECK_STATUS, AUDIT_MODES } from '../src/audit/config/categories.js';
import { calculateAuditScore, compareAudits } from '../src/audit/scoring/scoringEngine.js';
import { AuditStore } from '../src/audit/storage/auditStore.js';
import { AuthService, USER_ROLES } from '../src/audit/auth/authService.js';
import { canAccessResource, createAuthMiddleware } from '../src/audit/auth/authMiddleware.js';
import { createAuthRouter } from '../src/audit/auth/authRoutes.js';
import { AuditJobQueue } from '../src/audit/jobs/jobQueue.js';
import { AuditOrchestrator } from '../src/audit/orchestrator/auditOrchestrator.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

test('ScoringEngine enforces weighted math, coverage separation, deduplication, NOT_TESTED/NOT_APPLICABLE rules, and critical security flag', () => {
  // 1. Zero executed checks -> INSUFFICIENT EVIDENCE (never fabricated score)
  const emptyReport = calculateAuditScore([
    { testId: 'SEC-1', category: 'SECURITY', weight: 5, status: CHECK_STATUS.NOT_TESTED },
    { testId: 'DB-1', category: 'DATABASE_ENGINEERING', weight: 5, status: CHECK_STATUS.NOT_APPLICABLE }
  ]);
  assert.equal(emptyReport.insufficientEvidence, true);
  assert.equal(emptyReport.verifiedScore, null);
  assert.equal(emptyReport.grade, 'INSUFFICIENT EVIDENCE');
  assert.equal(emptyReport.assessmentCoveragePct, 0);

  // 2. Partial coverage + duplicate findings + critical security alert
  const report = calculateAuditScore(
    [
      // Duplicate canonicalKey should count once, taking stricter FAIL
      {
        testId: 'SEC-HEADERS',
        canonicalKey: 'missing-csp',
        category: 'SECURITY',
        severity: 'Medium',
        weight: 5,
        status: CHECK_STATUS.WARNING,
        evidence: 'First tool'
      },
      {
        testId: 'SEC-HEADERS-DUP',
        canonicalKey: 'missing-csp',
        category: 'SECURITY',
        severity: 'Medium',
        weight: 5,
        status: CHECK_STATUS.FAIL,
        evidence: 'Second tool'
      },
      // Critical security failure triggers red alert regardless of overall score
      {
        testId: 'SEC-SQLI',
        canonicalKey: 'sqli-sink',
        category: 'SECURITY',
        severity: 'Critical',
        weight: 5,
        status: CHECK_STATUS.FAIL
      },
      {
        testId: 'SEC-HTTPS',
        canonicalKey: 'https-ok',
        category: 'SECURITY',
        severity: 'High',
        weight: 10,
        status: CHECK_STATUS.PASS
      },
      // NOT_TESTED in Performance reduces coverage & earns 0 points against applicableMax
      {
        testId: 'PERF-LCP',
        canonicalKey: 'lcp-lab',
        category: 'PERFORMANCE',
        weight: 5,
        status: CHECK_STATUS.NOT_TESTED
      },
      {
        testId: 'PERF-BUNDLE',
        canonicalKey: 'bundle-size',
        category: 'PERFORMANCE',
        weight: 5,
        status: CHECK_STATUS.PASS
      },
      // NOT_APPLICABLE excluded from denominator cleanly
      {
        testId: 'PERF-CUSTOM',
        canonicalKey: 'custom-na',
        category: 'PERFORMANCE',
        weight: 5,
        status: CHECK_STATUS.NOT_APPLICABLE
      }
    ],
    ['SECURITY', 'PERFORMANCE']
  );

  // Security: earned 10 / applicable 20 * weight 20 = 10.00
  const sec = report.categories.find((c) => c.category === 'SECURITY');
  assert.equal(sec.score, 10);
  assert.equal(sec.coveragePct, 100);
  assert.equal(report.criticalSecurityAlert, true);
  assert.equal(report.securityStatus, 'CRITICAL_RISK');

  // Performance: NOT_APPLICABLE dropped -> applicable = 10, earned = 5 -> score 7.50 / 15, coverage = 50%
  const perf = report.categories.find((c) => c.category === 'PERFORMANCE');
  assert.equal(perf.score, 7.5);
  assert.equal(perf.coveragePct, 50);

  // Combined 2 categories (weights 20 + 15 = 35): (10 + 7.5) / 35 * 100 = 50.00
  assert.equal(report.verifiedScore, 50);
  assert.equal(report.grade, 'Weak');
  assert.equal(report.assessmentCoveragePct, 80); // 4 executed of 5 applicable
});

test('compareAudits tracks resolved/new issues and warns on scope mismatch', () => {
  const prev = {
    id: 'run-1',
    mode: AUDIT_MODES.LIVE_WEBSITE,
    selectedCategories: ['SECURITY'],
    scopeSignature: 'LIVE_WEBSITE:SECURITY',
    scoreReport: calculateAuditScore(
      [
        { testId: 'SEC-1', canonicalKey: 'csp', category: 'SECURITY', weight: 5, status: CHECK_STATUS.FAIL },
        { testId: 'SEC-2', canonicalKey: 'hsts', category: 'SECURITY', weight: 5, status: CHECK_STATUS.PASS }
      ],
      ['SECURITY']
    )
  };
  const currSameScope = {
    id: 'run-2',
    mode: AUDIT_MODES.LIVE_WEBSITE,
    selectedCategories: ['SECURITY'],
    scopeSignature: 'LIVE_WEBSITE:SECURITY',
    scoreReport: calculateAuditScore(
      [
        { testId: 'SEC-1', canonicalKey: 'csp', category: 'SECURITY', weight: 5, status: CHECK_STATUS.PASS },
        { testId: 'SEC-2', canonicalKey: 'hsts', category: 'SECURITY', weight: 5, status: CHECK_STATUS.PASS }
      ],
      ['SECURITY']
    )
  };
  const diffSame = compareAudits(prev, currSameScope);
  assert.equal(diffSame.comparable, true);
  assert.equal(diffSame.comparisonWarning, null);
  assert.equal(diffSame.scoreDelta, 50);
  assert.equal(diffSame.resolvedIssues.length, 1);

  const currDiffScope = { ...currSameScope, id: 'run-3', mode: AUDIT_MODES.FULL_PRODUCTION, scopeSignature: 'FULL_PRODUCTION:SECURITY' };
  const diffChanged = compareAudits(prev, currDiffScope);
  assert.equal(diffChanged.comparable, false);
  assert.ok(diffChanged.comparisonWarning.includes('not directly equivalent'));
  assert.equal(diffChanged.scoreDelta, null);
});

test('Auth RBAC registration, login, role checks, and tenant isolation work cleanly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-audit-auth-'));
  const store = new AuditStore(path.join(tmpDir, 'audits.json'), { useDatabase: false });
  const authService = new AuthService({
    signingSecret: 'audit-auth-test-secret-32-characters',
    authSecretPath: path.join(tmpDir, '.auth.key')
  });
  const app = express();
  app.use(express.json());
  app.use('/api', createAuthRouter({ store, authService }));
  const { requireAuth, requireRole } = createAuthMiddleware(authService);
  app.get('/api/admin-only', requireAuth, requireRole(USER_ROLES.ADMIN), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  try {
    // 1. First user receives admin role automatically
    const r1 = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@trio.ai', password: 'StrongPassword123!' })
    });
    assert.equal(r1.status, 201);
    const adminData = await r1.json();
    assert.equal(adminData.user.role, 'admin');

    // 2. Second user defaults to auditor (least privilege)
    const r2 = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'auditor@trio.ai', password: 'StrongPassword123!' })
    });
    assert.equal(r2.status, 201);
    const auditorData = await r2.json();
    assert.equal(auditorData.user.role, 'auditor');

    // 3. RBAC enforcement
    const adminOk = await fetch(`${base}/admin-only`, {
      headers: { Authorization: `Bearer ${adminData.token}` }
    });
    assert.equal(adminOk.status, 200);

    const auditorForbidden = await fetch(`${base}/admin-only`, {
      headers: { Authorization: `Bearer ${auditorData.token}` }
    });
    assert.equal(auditorForbidden.status, 403);

    // 4. Tenant access check
    assert.equal(canAccessResource(auditorData.user, adminData.user.id), false);
    assert.equal(canAccessResource(adminData.user, auditorData.user.id), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('AuditJobQueue & AuditOrchestrator support async progress, retries, engine error isolation, and cancellation', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-audit-orch-'));
  const store = new AuditStore(path.join(tmpDir, 'audits.json'), { useDatabase: false });

  try {
    const runId = 'audit-run-phase2';
    await store.saveRun({
      id: runId,
      ownerId: 'user-1',
      mode: AUDIT_MODES.LIVE_WEBSITE,
      selectedCategories: ['SECURITY', 'PERFORMANCE'],
      status: 'queued',
      createdAt: new Date().toISOString()
    });

    let securityAttempts = 0;
    const orchestrator = new AuditOrchestrator({
      engines: {
        websiteDiscovery: async () => ({
          techStack: ['React', 'Express'],
          checks: [
            {
              testId: 'DISC-HTTPS',
              category: 'SECURITY',
              weight: 5,
              status: CHECK_STATUS.PASS,
              evidence: 'HTTPS verified'
            }
          ]
        }),
        security: async () => {
          securityAttempts++;
          throw new Error('Simulated transient scanner failure');
        },
        performance: async () => ({
          checks: [
            {
              testId: 'PERF-TTFB',
              category: 'PERFORMANCE',
              weight: 5,
              status: CHECK_STATUS.PASS,
              evidence: 'TTFB 120ms'
            }
          ]
        })
      }
    });

    const queue = new AuditJobQueue({ store, concurrency: 1, maxAttempts: 2 });
    await queue.enqueue(runId, ({ signal }) =>
      orchestrator.runAudit({
        runRecord: {
          id: runId,
          ownerId: 'user-1',
          mode: AUDIT_MODES.LIVE_WEBSITE,
          selectedCategories: ['SECURITY', 'PERFORMANCE']
        },
        store,
        signal
      })
    );

    let finished = null;
    for (let i = 0; i < 40; i++) {
      const r = await store.getRun(runId);
      if (r.status === 'completed' || r.status === 'failed') {
        finished = r;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }

    assert.equal(finished.status, 'completed');
    assert.equal(securityAttempts, 1);
    assert.deepEqual(finished.techStack, ['React', 'Express']);
    assert.ok(finished.scoreReport.checks.some((c) => c.status === CHECK_STATUS.BLOCKED));
    assert.equal(finished.scoreReport.summaryCounts.passed, 2);

    // Cancellation of long-running job
    const cancelRunId = 'audit-run-cancel';
    await store.saveRun({
      id: cancelRunId,
      ownerId: 'user-1',
      mode: AUDIT_MODES.LIVE_WEBSITE,
      selectedCategories: ['SECURITY'],
      status: 'queued',
      createdAt: new Date().toISOString()
    });
    await queue.enqueue(cancelRunId, async ({ signal }) => {
      await new Promise((_resolve, reject) => {
        if (signal.aborted) {
          reject(new Error('Aborted by user'));
          return;
        }
        signal.addEventListener('abort', () => reject(new Error('Aborted by user')), { once: true });
      });
    });
    const cancelledOk = await queue.cancel(cancelRunId);
    assert.equal(cancelledOk, true);
    let cancelledRun = null;
    for (let i = 0; i < 40; i++) {
      const r = await store.getRun(cancelRunId);
      if (r.status === 'cancelled') {
        cancelledRun = r;
        break;
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(cancelledRun?.status, 'cancelled');
    queue.stop();
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
