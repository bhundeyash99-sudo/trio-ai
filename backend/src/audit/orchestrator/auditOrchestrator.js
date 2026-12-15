import {
  ALL_CATEGORY_IDS,
  AUDIT_MODES,
  CHECK_STATUS
} from '../config/categories.js';
import { calculateAuditScore } from '../scoring/scoringEngine.js';

/**
 * Coordinates modular audit engines asynchronously with live progress tracking,
 * phase isolation (engine failures emit BLOCKED checks rather than silently dropping),
 * cancellation checking, and final deterministic 100-point scoring.
 */
export class AuditOrchestrator {
  constructor({ engines = {} } = {}) {
    this.engines = engines;
  }

  async runAudit({ runRecord, store, signal, llmContext = {} }) {
    const selectedCategories = runRecord.selectedCategories?.length
      ? runRecord.selectedCategories
      : ALL_CATEGORY_IDS;
    const categorySet = new Set(selectedCategories);

    const isLiveEnabled =
      runRecord.mode === AUDIT_MODES.LIVE_WEBSITE ||
      runRecord.mode === AUDIT_MODES.FULL_PRODUCTION;
    const isSourceEnabled =
      runRecord.mode === AUDIT_MODES.SOURCE_CODE ||
      runRecord.mode === AUDIT_MODES.FULL_PRODUCTION;

    const checks = [];
    const artifacts = {
      techStack: [],
      websiteDiscovery: null,
      repoSummary: null,
      endpoints: [],
      databaseSummary: null,
      performanceMetrics: null,
      accessibilitySeoSummary: null,
      loadTestResult: null,
      aiReview: null
    };

    const steps = this._buildExecutionPlan({
      isLiveEnabled,
      isSourceEnabled,
      categorySet,
      options: runRecord.options || {}
    });

    const totalPhases = Math.max(1, steps.length);
    let completedPhases = 0;

    const emitProgress = async (currentPhase, extra = {}) => {
      const liveScore = calculateAuditScore(checks, selectedCategories);
      await store.updateRun(runRecord.id, (prev) => ({
        ...prev,
        status: 'running',
        progress: {
          currentPhase,
          phasesCompleted: completedPhases,
          totalPhases,
          testsCompleted: liveScore.summaryCounts.executed,
          testsRemaining: Math.max(0, totalPhases - completedPhases),
          passed: liveScore.summaryCounts.passed,
          failed: liveScore.summaryCounts.failed,
          warnings: liveScore.summaryCounts.warning,
          blocked: liveScore.summaryCounts.blocked,
          notTested: liveScore.summaryCounts.notTested
        },
        ...extra
      }));
    };

    await emitProgress('Initializing audit pipeline');

    const context = {
      runRecord,
      targetUrl: runRecord.targetUrl || '',
      repoSource: runRecord.repoSource || null,
      options: runRecord.options || {},
      isLiveEnabled,
      isSourceEnabled,
      categorySet,
      artifacts,
      checks,
      llmContext,
      signal
    };

    try {
      for (const step of steps) {
        if (signal?.aborted) {
          throw new Error('Audit run cancelled or timed out.');
        }

        await emitProgress(step.label);

        const engineFn = this.engines[step.engineKey];
        if (typeof engineFn !== 'function') {
          completedPhases += 1;
          continue;
        }

        try {
          const result = await engineFn(context);
          if (Array.isArray(result?.checks)) {
            checks.push(...result.checks);
          }
          if (result?.artifacts && typeof result.artifacts === 'object') {
            Object.assign(artifacts, result.artifacts);
          }
          if (Array.isArray(result?.techStack)) {
            artifacts.techStack = [...new Set([...artifacts.techStack, ...result.techStack])];
          }
          if (Array.isArray(result?.endpoints)) {
            artifacts.endpoints.push(...result.endpoints);
          }
        } catch (engineErr) {
          if (signal?.aborted) throw engineErr;
          checks.push({
            testId: `${step.engineKey.toUpperCase()}-BLOCKED`,
            canonicalKey: `engine-blocked-${step.engineKey}`,
            category: step.fallbackCategory,
            name: `${step.label} execution blocked`,
            description: `Engine failed safely without halting remaining audit modules.`,
            severity: 'Medium',
            weight: 1,
            status: CHECK_STATUS.BLOCKED,
            evidence: { error: engineErr.message },
            remediation: 'Verify target reachability, credentials, or repository format and retry.'
          });
        }

        completedPhases += 1;
      }
    } finally {
      if (typeof context.cleanup === 'function') {
        try {
          await context.cleanup();
        } catch {
          // Best-effort temp workspace cleanup
        }
      }
    }

    const scoreReport = calculateAuditScore(checks, selectedCategories);
    const scopeSignature = `${runRecord.mode}:${[...selectedCategories].sort().join(',')}`;
    const completedAt = new Date().toISOString();

    return store.updateRun(runRecord.id, (prev) => ({
      ...prev,
      status: 'completed',
      scopeSignature,
      techStack: artifacts.techStack,
      endpoints: artifacts.endpoints,
      artifacts: {
        websiteDiscovery: artifacts.websiteDiscovery,
        repoSummary: artifacts.repoSummary,
        databaseSummary: artifacts.databaseSummary,
        performanceMetrics: artifacts.performanceMetrics,
        accessibilitySeoSummary: artifacts.accessibilitySeoSummary,
        loadTestResult: artifacts.loadTestResult,
        aiReview: artifacts.aiReview
      },
      scoreReport,
      progress: {
        currentPhase: 'Completed',
        phasesCompleted: totalPhases,
        totalPhases,
        testsCompleted: scoreReport.summaryCounts.executed,
        testsRemaining: 0,
        passed: scoreReport.summaryCounts.passed,
        failed: scoreReport.summaryCounts.failed,
        warnings: scoreReport.summaryCounts.warning,
        blocked: scoreReport.summaryCounts.blocked,
        notTested: scoreReport.summaryCounts.notTested
      },
      completedAt
    }));
  }

  _buildExecutionPlan({ isLiveEnabled, isSourceEnabled, categorySet, options }) {
    const plan = [];
    if (isLiveEnabled) {
      plan.push({
        engineKey: 'websiteDiscovery',
        label: 'Website Discovery & SSRF Validation',
        fallbackCategory: 'SECURITY'
      });
    }
    if (isSourceEnabled) {
      plan.push({
        engineKey: 'repoIngestor',
        label: 'Sandboxed Repository Ingestion & Tech Detection',
        fallbackCategory: 'CODE_QUALITY'
      });
    }
    if (categorySet.has('SECURITY')) {
      plan.push({
        engineKey: 'security',
        label: 'Security & ASVS 5.0 Audit',
        fallbackCategory: 'SECURITY'
      });
    }
    if (categorySet.has('API_ENGINEERING')) {
      plan.push({
        engineKey: 'apiTesting',
        label: 'API Discovery & Safe Endpoint Probing',
        fallbackCategory: 'API_ENGINEERING'
      });
    }
    if (categorySet.has('DATABASE_ENGINEERING')) {
      plan.push({
        engineKey: 'database',
        label: 'Database Architecture & Schema Audit',
        fallbackCategory: 'DATABASE_ENGINEERING'
      });
    }
    if ((categorySet.has('CODE_QUALITY') || categorySet.has('TESTING_QA')) && isSourceEnabled) {
      plan.push({
        engineKey: 'codeQuality',
        label: 'Code Quality, Architecture & Test Suite Audit',
        fallbackCategory: 'CODE_QUALITY'
      });
    }
    if (categorySet.has('PERFORMANCE')) {
      plan.push({
        engineKey: 'performance',
        label: 'Performance & Bundle Diagnostics',
        fallbackCategory: 'PERFORMANCE'
      });
    }
    if (categorySet.has('ACCESSIBILITY_UX') || categorySet.has('SEO_BEST_PRACTICES')) {
      plan.push({
        engineKey: 'accessibilitySeo',
        label: 'Accessibility (WCAG 2.2 AA) & SEO Audit',
        fallbackCategory: 'ACCESSIBILITY_UX'
      });
    }
    if (categorySet.has('RELIABILITY_LOAD') && isLiveEnabled && options?.loadTest?.enabled) {
      plan.push({
        engineKey: 'loadTesting',
        label: 'Controlled Load & Reliability Probing',
        fallbackCategory: 'RELIABILITY_LOAD'
      });
    } else if (categorySet.has('RELIABILITY_LOAD')) {
      plan.push({
        engineKey: 'loadTesting',
        label: 'Reliability & Resilience Assessment',
        fallbackCategory: 'RELIABILITY_LOAD'
      });
    }
    if (this.engines.aiReview) {
      plan.push({
        engineKey: 'aiReview',
        label: 'AI Architectural & Code Review Layer',
        fallbackCategory: 'CODE_QUALITY'
      });
    }
    return plan;
  }
}
