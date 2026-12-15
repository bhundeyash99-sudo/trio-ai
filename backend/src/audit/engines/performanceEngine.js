import { CHECK_STATUS } from '../config/categories.js';
import { safeFetchUrl } from '../security/ssrfGuard.js';

export async function runPerformanceEngine(
  context,
  { fetchImpl = globalThis.fetch, lookupFn, lighthouseRunner = null } = {}
) {
  const discovery = context.artifacts?.websiteDiscovery;
  const repo = context.artifacts?.repoSummary;
  const checks = [];

  let jsBytes = 0;
  let cssBytes = 0;
  let sampledAssets = [];
  let ttfbMs = discovery?.ttfbMs ?? null;

  if (discovery) {
    const headers = discovery.headers || {};
    const html = discovery.html || '';
    const assets = discovery.assets || { scripts: [], styles: [], images: [] };

    // 1. TTFB check
    checks.push({
      testId: 'PERF-TTFB',
      canonicalKey: 'perf-ttfb',
      category: 'PERFORMANCE',
      name: 'Time to First Byte (TTFB)',
      description: 'Measures initial server response latency in milliseconds.',
      severity: 'High',
      weight: 2.5,
      status:
        ttfbMs === null
          ? CHECK_STATUS.NOT_TESTED
          : ttfbMs <= 400
            ? CHECK_STATUS.PASS
            : ttfbMs <= 800
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
      evidence: { ttfbMs, metricSource: 'lab_http_probe' },
      remediation: ttfbMs > 400 ? 'Add edge caching, optimize backend queries, or reduce cold-start overhead.' : ''
    });

    // 2. Compression & caching
    const encoding = (headers['content-encoding'] || '').toLowerCase();
    const hasCompression = /\b(br|gzip|deflate|zstd)\b/.test(encoding);
    const cacheControl = headers['cache-control'] || '';
    checks.push({
      testId: 'PERF-COMPRESSION-CACHE',
      canonicalKey: 'perf-compression-and-cache',
      category: 'PERFORMANCE',
      name: 'HTTP Compression & Caching Policy',
      severity: 'Medium',
      weight: 2.5,
      status: hasCompression || cacheControl ? (hasCompression && cacheControl ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING) : CHECK_STATUS.WARNING,
      evidence: { contentEncoding: encoding || 'none', cacheControl: cacheControl || 'absent' },
      remediation: 'Enable Brotli/Gzip compression and explicit Cache-Control headers on immutable static assets.'
    });

    // 3. Render-blocking scripts in <head>
    const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
    const headHtml = headMatch ? headMatch[1] : '';
    const blockingHeadScripts = [];
    const headScriptRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = headScriptRe.exec(headHtml)) !== null) {
      if (!/\b(defer|async)\b/i.test(m[0]) && !/type\s*=\s*["']module["']/i.test(m[0])) {
        blockingHeadScripts.push(m[1]);
      }
    }
    checks.push({
      testId: 'PERF-RENDER-BLOCKING',
      canonicalKey: 'perf-render-blocking-scripts',
      category: 'PERFORMANCE',
      name: 'Render-Blocking Head Scripts',
      severity: 'Medium',
      weight: 2,
      status: blockingHeadScripts.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { blockingHeadScripts },
      remediation: blockingHeadScripts.length > 0 ? 'Defer non-critical scripts with defer, async, or ES module loading.' : ''
    });

    // 4. Sample JS/CSS bundle sizes safely
    for (const s of (assets.scripts || []).slice(0, 4)) {
      try {
        const res = await safeFetchUrl(s.url, {
          allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
          fetchImpl,
          lookupFn,
          timeoutMs: 6000,
          maxBytes: 1536 * 1024,
          signal: context.signal
        });
        jsBytes += res.byteLength;
        sampledAssets.push({ type: 'js', url: s.url, bytes: res.byteLength });
      } catch {
        // Ignore cross-origin/blocked script asset
      }
    }
    for (const st of (assets.styles || []).slice(0, 3)) {
      try {
        const res = await safeFetchUrl(st.url, {
          allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
          fetchImpl,
          lookupFn,
          timeoutMs: 6000,
          maxBytes: 512 * 1024,
          signal: context.signal
        });
        cssBytes += res.byteLength;
        sampledAssets.push({ type: 'css', url: st.url, bytes: res.byteLength });
      } catch {
        // Ignore cross-origin/blocked style asset
      }
    }

    if (sampledAssets.length > 0) {
      const jsKb = Math.round(jsBytes / 1024);
      checks.push({
        testId: 'PERF-BUNDLE-WEIGHT',
        canonicalKey: 'perf-bundle-size',
        category: 'PERFORMANCE',
        name: 'Observed JS & CSS Transfer Budget',
        severity: 'Medium',
        weight: 2.5,
        status: jsKb <= 350 ? CHECK_STATUS.PASS : jsKb <= 750 ? CHECK_STATUS.WARNING : CHECK_STATUS.FAIL,
        evidence: { jsKb, cssKb: Math.round(cssBytes / 1024), sampledAssets },
        remediation: jsKb > 350 ? 'Code-split heavy vendor libraries (React.lazy / manualChunks) to reduce initial JS weight.' : ''
      });
    }

    // 5. Image dimensions & lazy-loading
    const imgs = assets.images || [];
    if (imgs.length > 0) {
      const missingDims = imgs.filter((tag) => !/\bwidth\s*=/.test(tag) || !/\bheight\s*=/.test(tag)).length;
      const lazyUsed = imgs.some((tag) => /\bloading\s*=\s*["']lazy["']/i.test(tag));
      checks.push({
        testId: 'PERF-IMAGE-OPT',
        canonicalKey: 'perf-image-optimization',
        category: 'PERFORMANCE',
        name: 'Image Sizing & Lazy-Loading Hints',
        severity: 'Low',
        weight: 1.5,
        status: missingDims === 0 && (lazyUsed || imgs.length <= 2) ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { imageCount: imgs.length, missingDimensionsCount: missingDims, lazyUsed },
        remediation: 'Add explicit width/height attributes to images (reduces CLS) and loading="lazy" below the fold.'
      });
    }
  }

  // Source-level React/bundle code-splitting checks
  if (repo?.files?.length) {
    const feFiles = repo.files.filter((f) => /\.(jsx|tsx|js|ts|vue)$/i.test(f.relPath));
    const hasCodeSplitting = feFiles.some((f) => /\b(React\.lazy|dynamic\(|import\()\b/.test(f.content));
    const hasInlineReRenderRisks = feFiles.filter((f) => /useEffect\s*\([^)]+\)\s*$/m.test(f.content)).length;
    checks.push({
      testId: 'PERF-CODE-SPLITTING',
      canonicalKey: 'perf-code-splitting-source',
      category: 'PERFORMANCE',
      name: 'Lazy Loading & Route Code-Splitting',
      severity: 'Medium',
      weight: 2,
      status: hasCodeSplitting ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { hasCodeSplitting, inspectedFrontendFiles: feFiles.length, effectCount: hasInlineReRenderRisks },
      remediation: hasCodeSplitting ? '' : 'Introduce dynamic route imports or React.lazy for heavy charts and secondary pages.'
    });
  }

  // Lab Core Web Vitals (Lighthouse / CDP adapter if configured; honest NOT_TESTED otherwise)
  let labVitals = null;
  if (typeof lighthouseRunner === 'function' && discovery) {
    labVitals = await lighthouseRunner(discovery.finalUrl, { signal: context.signal });
    checks.push({
      testId: 'PERF-LAB-WEB-VITALS',
      canonicalKey: 'perf-lab-core-web-vitals',
      category: 'PERFORMANCE',
      name: 'Lab Web Vitals (Mobile & Desktop Lighthouse)',
      severity: 'High',
      weight: 4,
      status:
        labVitals.performanceScore >= 85
          ? CHECK_STATUS.PASS
          : labVitals.performanceScore >= 55
            ? CHECK_STATUS.WARNING
            : CHECK_STATUS.FAIL,
      evidence: { ...labVitals, dataType: 'synthetic_lab_metric_not_real_user_field_data' },
      remediation: 'Optimize LCP hero rendering, reduce main-thread JS long tasks, and stabilize CLS elements.'
    });
  } else {
    checks.push({
      testId: 'PERF-LAB-WEB-VITALS',
      canonicalKey: 'perf-lab-core-web-vitals',
      category: 'PERFORMANCE',
      name: 'Lab Web Vitals (LCP / INP / CLS / FCP)',
      severity: 'Medium',
      weight: 4,
      status: CHECK_STATUS.NOT_TESTED,
      evidence:
        'Lighthouse / Chromium CDP binary not available in current runtime; synthetic lab Web Vitals remain NOT TESTED (never fabricated).'
    });
  }

  return {
    checks,
    artifacts: {
      performanceMetrics: {
        ttfbMs,
        jsBytes,
        cssBytes,
        sampledAssets,
        labVitals,
        metricNote: 'All metrics represent controlled synthetic probes, not real-user CrUX field telemetry.'
      }
    }
  };
}
