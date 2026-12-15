import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CHECK_STATUS } from '../config/categories.js';
import { safeFetchUrl, validatePublicTargetUrl } from '../security/ssrfGuard.js';

const execFileAsync = promisify(execFile);

export const LOAD_PROFILES = {
  BASELINE: { virtualUsers: 3, durationSeconds: 3, rampUpSeconds: 0, requestDelayMs: 100 },
  NORMAL: { virtualUsers: 8, durationSeconds: 5, rampUpSeconds: 1, requestDelayMs: 50 },
  STRESS: { virtualUsers: 20, durationSeconds: 8, rampUpSeconds: 2, requestDelayMs: 25 },
  SPIKE: { virtualUsers: 25, durationSeconds: 5, rampUpSeconds: 0, requestDelayMs: 10 },
  SOAK: { virtualUsers: 10, durationSeconds: 12, rampUpSeconds: 2, requestDelayMs: 100 }
};

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

export async function runLoadTestingEngine(
  context,
  { fetchImpl = globalThis.fetch, lookupFn, k6Runner = null } = {}
) {
  const checks = [];
  const repo = context.artifacts?.repoSummary;
  const cfg = context.options?.loadTest || {};

  // Static Reliability assessment whenever source code exists
  if (repo?.files?.length) {
    const code = repo.files.map((f) => f.content).join('\n');
    const hasRetriesOrBackoff = /\b(backoff|retry|retries|attempt|Retry-After)\b/i.test(code);
    const hasGracefulShutdown = /\b(SIGTERM|SIGINT|server\.close|graceful)\b/.test(code);
    checks.push({
      testId: 'REL-RESILIENCE-PATTERNS',
      canonicalKey: 'reliability-retries-shutdown',
      category: 'RELIABILITY_LOAD',
      name: 'Retries, Backoff & Graceful Shutdown',
      severity: 'Medium',
      weight: 3,
      status: hasRetriesOrBackoff && hasGracefulShutdown ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { hasRetriesOrBackoff, hasGracefulShutdown },
      remediation: 'Implement bounded exponential backoff retries and SIGTERM/SIGINT graceful server shutdown.'
    });
  }

  if (!context.isLiveEnabled || !context.targetUrl || !cfg.enabled) {
    checks.push({
      testId: 'REL-LOAD-EXECUTION',
      canonicalKey: 'load-test-execution',
      category: 'RELIABILITY_LOAD',
      name: 'Concurrency & Load Stress Test',
      severity: 'Medium',
      weight: 5,
      status: CHECK_STATUS.NOT_TESTED,
      evidence: cfg.enabled
        ? 'Load testing requires a Live Website URL.'
        : 'Controlled load testing was not requested; skipped by safe default.'
    });
    return { checks, artifacts: { loadTestResult: null } };
  }

  // Strict authorization gate before sending concurrent traffic
  if (!cfg.authorizedConfirmed) {
    checks.push({
      testId: 'REL-LOAD-EXECUTION',
      canonicalKey: 'load-test-execution',
      category: 'RELIABILITY_LOAD',
      name: 'Concurrency & Load Stress Test',
      severity: 'High',
      weight: 5,
      status: CHECK_STATUS.BLOCKED,
      evidence:
        'Load testing blocked: explicit target authorization confirmation (authorizedConfirmed=true) is required to prevent unauthorized or destructive production load.',
      remediation: 'Confirm ownership/staging authorization before running Baseline or Stress profiles.'
    });
    return {
      checks,
      artifacts: {
        loadTestResult: {
          blocked: true,
          reason: 'Authorization confirmation required before running load tests.'
        }
      }
    };
  }

  const profileKey = LOAD_PROFILES[cfg.profile] ? cfg.profile : 'BASELINE';
  const defaults = LOAD_PROFILES[profileKey];

  // Safe enforced bounds (no uncontrolled DDoS vectors)
  const virtualUsers = Math.max(1, Math.min(35, Number(cfg.virtualUsers) || defaults.virtualUsers));
  const durationSeconds = Math.max(1, Math.min(20, Number(cfg.durationSeconds) || defaults.durationSeconds));
  const requestDelayMs = Math.max(10, Math.min(1000, Number(cfg.requestDelayMs) || defaults.requestDelayMs));
  const targetUrl = cfg.targetUrl || context.targetUrl;

  await validatePublicTargetUrl(targetUrl, {
    allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
    lookupFn
  });

  if (typeof k6Runner === 'function') {
    const k6Res = await k6Runner({ targetUrl, profile: profileKey, virtualUsers, durationSeconds, signal: context.signal });
    const passed = k6Res.errorRatePct <= 2 && k6Res.p95Ms <= 1500;
    checks.push({
      testId: 'REL-LOAD-EXECUTION',
      canonicalKey: 'load-test-execution',
      category: 'RELIABILITY_LOAD',
      name: `Controlled Load Test (${profileKey} — k6)`,
      severity: 'High',
      weight: 5,
      status: passed ? CHECK_STATUS.PASS : k6Res.errorRatePct <= 5 ? CHECK_STATUS.WARNING : CHECK_STATUS.FAIL,
      evidence: k6Res
    });
    return { checks, artifacts: { loadTestResult: k6Res } };
  }

  // Try native k6 only if explicitly desired and installed; else use safe Node bounded HTTP runner
  let runnerUsed = 'node-bounded-http';
  try {
    await execFileAsync('k6', ['version'], { timeout: 2000 });
    runnerUsed = 'node-bounded-http (k6-available)';
  } catch {
    // Expected when k6 CLI is absent
  }

  const endAt = Date.now() + durationSeconds * 1000;
  const latencies = [];
  let totalRequests = 0;
  let errorCount = 0;
  let timeoutCount = 0;
  let totalBytes = 0;

  const startedAt = Date.now();
  const worker = async (vuIndex) => {
    const rampDelay = defaults.rampUpSeconds > 0 ? ((defaults.rampUpSeconds * 1000) / virtualUsers) * vuIndex : 0;
    if (rampDelay > 0) await new Promise((r) => setTimeout(r, rampDelay));

    while (Date.now() < endAt && !context.signal?.aborted) {
      const reqStart = performance.now();
      totalRequests++;
      try {
        const res = await safeFetchUrl(targetUrl, {
          method: 'GET',
          allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
          fetchImpl,
          lookupFn,
          timeoutMs: 5000,
          maxBytes: 256 * 1024,
          signal: context.signal
        });
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        totalBytes += res.byteLength || 0;
        if (res.status >= 500) errorCount++;
      } catch (err) {
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        errorCount++;
        if (/timeout|abort/i.test(err.message)) timeoutCount++;
      }
      await new Promise((r) => setTimeout(r, requestDelayMs));
    }
  };

  await Promise.all(Array.from({ length: virtualUsers }, (_, i) => worker(i)));
  const totalElapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);

  latencies.sort((a, b) => a - b);
  const sumLat = latencies.reduce((a, b) => a + b, 0);
  const avgLatencyMs = latencies.length ? Math.round((sumLat / latencies.length) * 100) / 100 : 0;
  const errorRatePct = totalRequests ? Math.round((errorCount / totalRequests) * 10000) / 100 : 0;
  const timeoutRatePct = totalRequests ? Math.round((timeoutCount / totalRequests) * 10000) / 100 : 0;

  const summary = {
    profile: profileKey,
    runner: runnerUsed,
    targetUrl,
    virtualUsers,
    durationSeconds,
    totalRequests,
    requestsPerSecond: Math.round((totalRequests / totalElapsedSec) * 100) / 100,
    avgLatencyMs,
    p50Ms: percentile(latencies, 50),
    p90Ms: percentile(latencies, 90),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    errorCount,
    errorRatePct,
    timeoutRatePct,
    throughputBytesPerSec: Math.round(totalBytes / totalElapsedSec),
    isProductionWarning: !Boolean(context.options?.allowPrivateTargets)
  };

  checks.push({
    testId: 'REL-LOAD-EXECUTION',
    canonicalKey: 'load-test-execution',
    category: 'RELIABILITY_LOAD',
    name: `Controlled Load Test (${profileKey})`,
    description: 'Measures latency percentiles, throughput, and error rate under bounded concurrency.',
    severity: 'High',
    weight: 5,
    status:
      errorRatePct <= 2 && summary.p95Ms <= 1200
        ? CHECK_STATUS.PASS
        : errorRatePct <= 10
          ? CHECK_STATUS.WARNING
          : CHECK_STATUS.FAIL,
    evidence: summary,
    remediation:
      errorRatePct > 2 || summary.p95Ms > 1200
        ? 'Optimize slow endpoints, add response caching, or scale horizontal worker capacity.'
        : ''
  });

  return {
    checks,
    artifacts: { loadTestResult: summary }
  };
}
