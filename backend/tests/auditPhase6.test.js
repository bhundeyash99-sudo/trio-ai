import test from 'node:test';
import assert from 'node:assert/strict';
import { runPerformanceEngine } from '../src/audit/engines/performanceEngine.js';
import { runAccessibilitySeoEngine } from '../src/audit/engines/accessibilitySeoEngine.js';
import { ALL_CATEGORY_IDS, CHECK_STATUS } from '../src/audit/config/categories.js';

test('PerformanceEngine evaluates TTFB, compression, render-blocking scripts, bundle weight, and honestly marks missing Chromium vitals NOT_TESTED', async () => {
  const html = `<!doctype html><html lang="en"><head>
    <script src="/blocking.js"></script>
  </head><body>
    <img src="/hero.jpg" />
  </body></html>`;

  const ctx = {
    options: {},
    categorySet: new Set(ALL_CATEGORY_IDS),
    artifacts: {
      websiteDiscovery: {
        finalUrl: 'https://perf.example.com/',
        ttfbMs: 180,
        headers: { 'content-encoding': 'br', 'cache-control': 'public, max-age=3600' },
        html,
        assets: {
          scripts: [{ url: 'https://perf.example.com/blocking.js' }],
          styles: [],
          images: ['<img src="/hero.jpg" />']
        }
      },
      repoSummary: {
        files: [{ relPath: 'src/App.jsx', content: 'const Page = React.lazy(() => import("./Page.jsx"));' }]
      }
    }
  };

  const res = await runPerformanceEngine(ctx, {
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async () => new Response('console.log("ok")', { status: 200 })
  });

  assert.equal(res.checks.find((c) => c.testId === 'PERF-TTFB').status, CHECK_STATUS.PASS);
  assert.equal(res.checks.find((c) => c.testId === 'PERF-RENDER-BLOCKING').status, CHECK_STATUS.WARNING);
  assert.equal(res.checks.find((c) => c.testId === 'PERF-LAB-WEB-VITALS').status, CHECK_STATUS.NOT_TESTED);
  assert.equal(res.checks.find((c) => c.testId === 'PERF-CODE-SPLITTING').status, CHECK_STATUS.PASS);
});

test('AccessibilitySeoEngine flags missing alt / blocked zoom and validates SEO metadata cleanly', async () => {
  const html = `<!doctype html><html lang="en"><head>
    <title>TRIO AI — Engineering Assessment Platform</title>
    <meta name="description" content="Comprehensive multi-engine engineering assessment platform verifying security, APIs, performance, and reliability." />
    <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
    <link rel="canonical" href="https://seo.example.com/" />
    <meta property="og:title" content="TRIO AI" />
  </head><body><main><h1>Audit</h1><img src="/a.png" /></main></body></html>`;

  const ctx = {
    categorySet: new Set(ALL_CATEGORY_IDS),
    artifacts: {
      websiteDiscovery: {
        finalUrl: 'https://seo.example.com/',
        html,
        robotsTxt: { present: true },
        sitemapXml: { present: true }
      }
    }
  };

  const res = await runAccessibilitySeoEngine(ctx);
  assert.equal(res.checks.find((c) => c.testId === 'A11Y-IMAGE-ALT').status, CHECK_STATUS.FAIL);
  assert.equal(res.checks.find((c) => c.testId === 'A11Y-MOBILE-VIEWPORT').status, CHECK_STATUS.FAIL);
  assert.equal(res.checks.find((c) => c.testId === 'SEO-META-BASICS').status, CHECK_STATUS.PASS);
  assert.equal(res.checks.find((c) => c.testId === 'SEO-CRAWLABILITY').status, CHECK_STATUS.PASS);
});
