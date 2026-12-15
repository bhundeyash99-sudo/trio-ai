import test from 'node:test';
import assert from 'node:assert/strict';
import { runDatabaseAuditEngine } from '../src/audit/engines/databaseAuditEngine.js';
import { runLoadTestingEngine } from '../src/audit/engines/loadTestingEngine.js';
import { CHECK_STATUS } from '../src/audit/config/categories.js';

test('DatabaseAuditEngine detects SQL/Firestore risks, N+1 loops, and distinguishes static observations from runtime DB tests', async () => {
  const ctx = {
    artifacts: {
      repoSummary: {
        files: [
          {
            relPath: 'db/schema.sql',
            ext: '.sql',
            content: 'CREATE TABLE items (id TEXT PRIMARY KEY); CREATE INDEX idx_items_id ON items(id);'
          },
          {
            relPath: 'firestore.rules',
            ext: '.rules',
            content: 'service cloud.firestore { match /{document=**} { allow read, write: if true; } }'
          },
          {
            relPath: 'src/jobs.js',
            ext: '.js',
            content: 'async function sync(ids) { for (const id of ids) { await pool.query("SELECT * FROM items WHERE id=$1", [id]); } }'
          }
        ]
      }
    }
  };

  const res = await runDatabaseAuditEngine(ctx);
  assert.ok(res.techStack.includes('PostgreSQL'));
  assert.ok(res.techStack.includes('Firebase Firestore'));
  assert.equal(res.checks.find((c) => c.testId === 'DB-RLS-RULES').status, CHECK_STATUS.FAIL);
  assert.equal(res.checks.find((c) => c.testId === 'DB-N-PLUS-ONE').status, CHECK_STATUS.WARNING);
  assert.equal(res.checks.find((c) => c.testId === 'DB-RUNTIME-READONLY').status, CHECK_STATUS.NOT_TESTED);
});

test('LoadTestingEngine blocks unauthorized load runs and measures RPS + percentile latencies when authorized', async () => {
  // 1. Blocked when enabled without authorizedConfirmed
  const blocked = await runLoadTestingEngine({
    isLiveEnabled: true,
    targetUrl: 'https://staging.example.com/',
    options: { loadTest: { enabled: true, authorizedConfirmed: false, profile: 'STRESS' } },
    artifacts: {}
  });
  assert.equal(blocked.checks.find((c) => c.testId === 'REL-LOAD-EXECUTION').status, CHECK_STATUS.BLOCKED);

  // 2. Authorized baseline run produces RPS & percentiles cleanly
  const ok = await runLoadTestingEngine(
    {
      isLiveEnabled: true,
      targetUrl: 'https://staging.example.com/health',
      options: {
        loadTest: {
          enabled: true,
          authorizedConfirmed: true,
          profile: 'BASELINE',
          virtualUsers: 3,
          durationSeconds: 1,
          requestDelayMs: 25
        }
      },
      artifacts: {}
    },
    {
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
  );

  const loadCheck = ok.checks.find((c) => c.testId === 'REL-LOAD-EXECUTION');
  assert.equal(loadCheck.status, CHECK_STATUS.PASS);
  assert.ok(ok.artifacts.loadTestResult.totalRequests >= 3);
  assert.ok(ok.artifacts.loadTestResult.p95Ms >= 0);
  assert.equal(ok.artifacts.loadTestResult.errorRatePct, 0);
});
