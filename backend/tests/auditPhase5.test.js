import test from 'node:test';
import assert from 'node:assert/strict';
import { runSecurityEngine } from '../src/audit/engines/securityEngine.js';
import {
  discoverEndpointsFromFiles,
  runApiTestingEngine
} from '../src/audit/engines/apiTestingEngine.js';
import { CHECK_STATUS } from '../src/audit/config/categories.js';

test('SecurityEngine detects missing headers, wildcard+credentials CORS, hardcoded secrets, SQLi, XSS, and SSRF sinks', async () => {
  const secretToken = 'AIzaSyFakeExposedSecretToken1234567890';
  const context = {
    options: {},
    artifacts: {
      websiteDiscovery: {
        finalUrl: 'https://vulnerable.example.com/',
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-credentials': 'true'
        }
      },
      repoSummary: {
        rootDir: '/tmp/sample',
        files: [
          {
            relPath: 'src/db.js',
            content: `const KEY = "${secretToken}";\nexport const q = (id) => db.query(\`SELECT * FROM users WHERE id = \${id}\`);`
          },
          {
            relPath: 'src/view.jsx',
            content: `export const V = ({ html }) => <div dangerouslySetInnerHTML={{ __html: html }} />;`
          },
          {
            relPath: 'src/proxy.js',
            content: `export const p = (req, res) => fetch(req.query.target);`
          }
        ]
      }
    }
  };

  const { checks } = await runSecurityEngine(context);

  const cors = checks.find((c) => c.testId === 'SEC-LIVE-CORS');
  const secrets = checks.find((c) => c.testId === 'SEC-HARDCODED-SECRETS');
  const sqli = checks.find((c) => c.testId === 'SEC-SQLI-SINKS');
  const xss = checks.find((c) => c.testId === 'SEC-XSS-SINKS');
  const ssrf = checks.find((c) => c.testId === 'SEC-SSRF-PATH-SINKS');

  assert.equal(cors.status, CHECK_STATUS.FAIL);
  assert.equal(secrets.status, CHECK_STATUS.FAIL);
  // Plaintext secret must never appear verbatim in audit evidence
  assert.equal(JSON.stringify(secrets.evidence).includes(secretToken), false);
  assert.equal(sqli.status, CHECK_STATUS.FAIL);
  assert.equal(xss.status, CHECK_STATUS.WARNING);
  assert.equal(ssrf.status, CHECK_STATUS.FAIL);
});

test('ApiTestingEngine discovers endpoints across Express, Next.js, FastAPI, Django, Laravel, Spring, and OpenAPI', async () => {
  const sampleFiles = [
    {
      relPath: 'backend/routes/items.js',
      content: `import { z } from 'zod';\nimport rateLimit from 'express-rate-limit';\nrouter.get('/items', requireAuth, fn);\nrouter.post('/items', fn);\nexport function errorHandler(err, req, res, next) {}`
    },
    {
      relPath: 'frontend/app/api/users/route.ts',
      content: `export async function GET() {}\nexport async function POST() {}`
    },
    {
      relPath: 'api/main.py',
      content: `@app.get("/py-health")\ndef health():\n    pass`
    },
    {
      relPath: 'shop/urls.py',
      content: `urlpatterns = [path("orders/", views.orders)]`
    },
    {
      relPath: 'routes/api.php',
      content: `Route::post('/invoices', [InvoiceController::class, 'store']);`
    },
    {
      relPath: 'src/UserController.java',
      content: `@RestController public class UserController { @GetMapping("/java/users") public void all() {} }`
    },
    {
      relPath: 'docs/openapi.json',
      content: JSON.stringify({ paths: { '/v1/reports': { get: { responses: { 200: {} } } } } })
    }
  ];

  const discovered = discoverEndpointsFromFiles(sampleFiles);
  const paths = discovered.map((e) => `${e.method} ${e.path}`);
  assert.ok(paths.includes('GET /items'));
  assert.ok(paths.includes('POST /items'));
  assert.ok(paths.includes('GET /api/users'));
  assert.ok(paths.includes('GET /py-health'));
  assert.ok(paths.includes('GET /orders/'));
  assert.ok(paths.includes('POST /invoices'));
  assert.ok(paths.includes('GET /java/users'));
  assert.ok(paths.includes('GET /v1/reports'));

  const { checks, endpoints } = await runApiTestingEngine(
    {
      targetUrl: 'https://api.example.com/',
      options: {},
      artifacts: {
        websiteDiscovery: { finalUrl: 'https://api.example.com/', headers: {} },
        repoSummary: { files: sampleFiles }
      }
    },
    {
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
  );

  assert.ok(endpoints.length >= 8);
  assert.equal(checks.find((c) => c.testId === 'API-LIVE-SAFE-PROBE').status, CHECK_STATUS.PASS);
  assert.equal(checks.find((c) => c.testId === 'API-VALIDATION').status, CHECK_STATUS.PASS);
});
