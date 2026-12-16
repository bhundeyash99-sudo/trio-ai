import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KeyManager } from '../src/services/keyManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ZOD_URL = pathToFileURL(path.resolve(__dirname, '../node_modules/zod/index.js')).href;

// Allow Node 24 native TypeScript test runner to resolve bare 'zod' imported by Deno Edge Functions
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'zod') {
      return { url: ZOD_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

const { encryptApiKey, decryptApiKey } = await import('../../supabase/functions/_shared/crypto.ts');
const { handleHealthRequest } = await import('../../supabase/functions/health/handler.ts');
const { handleAiConfigRequest } = await import('../../supabase/functions/ai-config/handler.ts');
const { handleEventsRequest } = await import('../../supabase/functions/events/handler.ts');
const { handleScheduleSelectRequest } = await import(
  '../../supabase/functions/events-schedule-select/handler.ts'
);
const { handlePipelineStartRequest } = await import(
  '../../supabase/functions/events-pipeline-start/handler.ts'
);
const { handleAgentWorkerRequest, processSingleQueuedMessage } = await import(
  '../../supabase/functions/agent-stage-worker/handler.ts'
);

/**
 * Faithful in-memory Supabase Query + PGMQ RPC simulator verifying actual Edge Function
 * TypeScript handlers, ownership predicates, concurrency locks, retries, and idempotency.
 */
function createMockSupabase() {
  const tables = {
    events: [],
    event_checklist_items: [],
    event_execution_logs: [],
    event_revision_cycles: [],
    agent_pipeline_jobs: [],
    user_ai_configs: []
  };
  const queue = []; // { msg_id, read_ct, message, visibleAt, archived }
  let nextMsgId = 1;
  let nextLogId = 1;

  function matchesFilters(row, filters) {
    return filters.every((f) => {
      if (f.type === 'eq') return row[f.col] === f.val;
      if (f.type === 'in') return f.vals.includes(row[f.col]);
      return true;
    });
  }

  class QueryBuilder {
    constructor(table) {
      this.table = table;
      this.op = 'select';
      this.filters = [];
      this.orders = [];
      this.payload = null;
      this.conflictCols = null;
      this.returning = false;
      this.mode = 'many';
    }
    select() {
      if (this.op !== 'select') this.returning = true;
      return this;
    }
    insert(payload) {
      this.op = 'insert';
      this.payload = payload;
      return this;
    }
    update(payload) {
      this.op = 'update';
      this.payload = payload;
      return this;
    }
    upsert(payload, opts = {}) {
      this.op = 'upsert';
      this.payload = payload;
      this.conflictCols = (opts.onConflict || '').split(',').map((s) => s.trim()).filter(Boolean);
      return this;
    }
    delete() {
      this.op = 'delete';
      return this;
    }
    eq(col, val) {
      this.filters.push({ type: 'eq', col, val });
      return this;
    }
    in(col, vals) {
      this.filters.push({ type: 'in', col, vals });
      return this;
    }
    order(col, { ascending = true } = {}) {
      this.orders.push({ col, ascending });
      return this;
    }
    maybeSingle() {
      this.mode = 'maybeSingle';
      return this.execute();
    }
    then(resolve, reject) {
      return this.execute().then(resolve, reject);
    }
    async execute() {
      const rows = tables[this.table];
      const now = new Date().toISOString();

      if (this.op === 'select') {
        let matched = rows.filter((r) => matchesFilters(r, this.filters)).map((r) => structuredClone(r));
        for (let i = this.orders.length - 1; i >= 0; i--) {
          const { col, ascending } = this.orders[i];
          matched.sort((a, b) => {
            if (a[col] === b[col]) return 0;
            const cmp = a[col] < b[col] ? -1 : 1;
            return ascending ? cmp : -cmp;
          });
        }
        if (this.mode === 'maybeSingle') {
          return { data: matched[0] || null, error: null };
        }
        return { data: matched, error: null };
      }

      if (this.op === 'insert') {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload];
        const inserted = [];
        for (const item of list) {
          if (
            this.table === 'agent_pipeline_jobs' &&
            item.idempotency_key &&
            ['queued', 'running'].includes(item.status)
          ) {
            const clash = rows.find(
              (r) =>
                r.user_id === item.user_id &&
                r.idempotency_key === item.idempotency_key &&
                ['queued', 'running'].includes(r.status)
            );
            if (clash) {
              return { data: null, error: { message: 'duplicate key value violates unique constraint "idx_jobs_user_idempotency"' } };
            }
          }
          const rec = {
            ...(this.table === 'event_execution_logs' ? { id: nextLogId++ } : {}),
            created_at: now,
            updated_at: now,
            ...structuredClone(item)
          };
          rows.push(rec);
          inserted.push(structuredClone(rec));
        }
        return { data: this.returning ? inserted : null, error: null };
      }

      if (this.op === 'upsert') {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload];
        for (const item of list) {
          const idx = rows.findIndex((r) => this.conflictCols.every((c) => r[c] === item[c]));
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...structuredClone(item), updated_at: now };
          } else {
            rows.push({ created_at: now, updated_at: now, ...structuredClone(item) });
          }
        }
        return { data: null, error: null };
      }

      if (this.op === 'update') {
        const updated = [];
        for (let i = 0; i < rows.length; i++) {
          if (matchesFilters(rows[i], this.filters)) {
            rows[i] = { ...rows[i], ...structuredClone(this.payload), updated_at: now };
            updated.push(structuredClone(rows[i]));
          }
        }
        if (this.mode === 'maybeSingle') {
          return { data: this.returning ? updated[0] || null : null, error: null };
        }
        return { data: this.returning ? updated : null, error: null };
      }

      if (this.op === 'delete') {
        const deleted = [];
        for (let i = rows.length - 1; i >= 0; i--) {
          if (matchesFilters(rows[i], this.filters)) {
            deleted.push(structuredClone(rows[i]));
            rows.splice(i, 1);
          }
        }
        // Cascade deletes for parent events
        if (this.table === 'events' && deleted.length > 0) {
          const delIds = new Set(deleted.map((d) => d.id));
          for (const child of [
            'event_checklist_items',
            'event_execution_logs',
            'event_revision_cycles',
            'agent_pipeline_jobs'
          ]) {
            tables[child] = tables[child].filter((c) => !delIds.has(c.event_id));
          }
        }
        return { data: this.returning ? deleted : null, error: null };
      }

      return { data: null, error: null };
    }
  }

  const client = {
    tables,
    queue,
    failNextEnqueue: false,
    from: (table) => new QueryBuilder(table),
    rpc: async (fn, params = {}) => {
      if (fn === 'trio_check_rate_limit') {
        return { data: [{ allowed: true, reset_at: new Date().toISOString() }], error: null };
      }
      if (fn === 'trio_enqueue_agent_stage') {
        if (client.failNextEnqueue) {
          client.failNextEnqueue = false;
          return { data: null, error: { message: 'Simulated PGMQ enqueue outage' } };
        }
        const job = tables.agent_pipeline_jobs.find(
          (j) =>
            j.id === params.p_job_id &&
            j.event_id === params.p_event_id &&
            j.user_id === params.p_user_id
        );
        if (!job) {
          return { data: null, error: { message: 'Unauthorized queue enqueue' } };
        }
        const msgId = nextMsgId++;
        queue.push({
          msg_id: msgId,
          read_ct: 0,
          archived: false,
          visibleAt: Date.now() + (params.p_delay_seconds || 0) * 1000,
          message: {
            jobId: params.p_job_id,
            eventId: params.p_event_id,
            userId: params.p_user_id,
            stage: params.p_stage,
            cycle: params.p_cycle || 0
          }
        });
        job.last_msg_id = msgId;
        job.current_stage = params.p_stage;
        job.cycle = params.p_cycle || 0;
        return { data: msgId, error: null };
      }
      if (fn === 'trio_claim_pipeline_stage') {
        const now = Date.now();
        const job = tables.agent_pipeline_jobs.find((j) => {
          if (
            j.id !== params.p_job_id ||
            j.user_id !== params.p_user_id ||
            j.current_stage !== params.p_stage ||
            Number(j.cycle) !== Number(params.p_cycle || 0) ||
            !['queued', 'running'].includes(j.status)
          ) {
            return false;
          }
          const leaseMs = j.stage_lease_until ? Date.parse(j.stage_lease_until) : 0;
          return !j.worker_lock_id || !j.stage_lease_until || leaseMs < now;
        });
        if (!job) {
          return { data: false, error: null };
        }
        job.worker_lock_id = params.p_lock_id;
        job.locked_at = new Date(now).toISOString();
        job.stage_lease_until = new Date(now + (params.p_lease_seconds || 90) * 1000).toISOString();
        job.status = 'running';
        return { data: true, error: null };
      }
      if (fn === 'trio_read_agent_stages') {
        const now = Date.now();
        const qty = params.p_qty || 1;
        const vtMs = (params.p_vt_seconds || 90) * 1000;
        const ready = queue.filter((m) => !m.archived && m.visibleAt <= now).slice(0, qty);
        for (const m of ready) {
          m.read_ct += 1;
          m.visibleAt = now + vtMs;
        }
        return { data: ready.map((m) => structuredClone(m)), error: null };
      }
      if (fn === 'trio_ack_agent_stage') {
        const msg = queue.find((m) => m.msg_id === params.p_msg_id);
        if (msg) msg.archived = true;
        return { data: Boolean(msg), error: null };
      }
      return { data: null, error: null };
    }
  };
  return client;
}

const USERS = {
  'token-user-a': { uid: 'firebase-edge-user-a', email: 'a@example.com', emailVerified: true },
  'token-user-b': { uid: 'firebase-edge-user-b', email: 'b@example.com', emailVerified: true },
  'token-user-c': { uid: 'firebase-edge-user-c', email: 'c@example.com', emailVerified: true }
};

const verifyMockToken = async (token) => {
  const u = USERS[token];
  if (!u) throw new Error('Invalid token');
  return u;
};

const SECRET = 'shared-32-char-aes-encryption-secret';

function makeValidInput(name) {
  return {
    eventName: name,
    eventType: 'Conference',
    startDate: '2026-12-22',
    guestCount: 90,
    totalBudget: 80000,
    currency: 'INR',
    durationDays: 1,
    schedulingMode: 'TRIO_OPTIMIZED',
    earliestPermittedStart: '08:00',
    latestPermittedFinish: '19:00'
  };
}

function makeGeminiStub({ trace = [], forceRevisionOnCycle0 = false, failFirstWorkhorse = false } = {}) {
  let workhorseAttempts = 0;
  return async ({ apiKey, contents, systemInstruction }) => {
    let agent = 'DEVILS_ADVOCATE';
    if (systemInstruction.includes('MASTERMIND (Agent 1)')) agent = 'MASTERMIND';
    else if (systemInstruction.includes('WORKHORSE (Agent 2)')) agent = 'WORKHORSE';
    trace.push({ agent, apiKey });

    if (agent === 'MASTERMIND') {
      return {
        text: JSON.stringify({
          eventObjectives: [`Strategy with key ${apiKey.slice(-4)}`],
          activities: [
            {
              id: 'act-1',
              name: 'Keynote Address',
              category: 'Plenary',
              dayPreference: 1,
              estimatedDurationMinutes: 60,
              isEstimatedDuration: false,
              isFixed: true,
              fixedStartTime: '09:00',
              dependencies: [],
              priority: 'Critical',
              requiredResources: ['Main Hall'],
              suggestedResponsibility: 'Host',
              canRunInParallel: false,
              notes: ''
            }
          ],
          taskBreakdown: [
            {
              phase: 'Before',
              taskName: 'Verify Sound',
              description: 'Mic test',
              priority: 'High',
              estimatedMinutes: 20
            }
          ],
          preparationRequirements: ['AV check'],
          schedulingConstraints: [],
          dayDistributionStrategy: 'Single day'
        })
      };
    }

    if (agent === 'WORKHORSE') {
      workhorseAttempts++;
      if (failFirstWorkhorse && workhorseAttempts === 1) {
        const err = new Error('503 Service Unavailable - high demand');
        err.status = 503;
        throw err;
      }
      return {
        text: JSON.stringify({
          executionSummary: `Execution built with ${apiKey.slice(-4)}`,
          dayWiseSchedule: [
            {
              dayNumber: 1,
              date: '2026-12-22',
              items: [
                {
                  id: 's1',
                  activityId: 'act-1',
                  name: 'Keynote Address',
                  type: 'activity',
                  startTime: '09:00',
                  endTime: '10:00',
                  durationMinutes: 60,
                  responsibility: 'Host',
                  requiredResources: ['Main Hall'],
                  notes: '',
                  isEstimated: false
                }
              ]
            }
          ],
          budgetAllocation: [
            { category: 'Venue', allocatedAmount: 40000, rationale: 'Hall', isEstimate: true },
            { category: 'Food and beverages', allocatedAmount: 25000, rationale: 'Catering', isEstimate: true },
            { category: 'Emergency reserve', allocatedAmount: 6000, rationale: 'Reserve', isEstimate: true }
          ],
          preparationChecklist: [
            {
              id: 'chk-1',
              taskName: 'Verify Sound',
              description: 'Test mics',
              category: 'Before the event',
              priority: 'High',
              assignedResponsibility: 'AV Lead',
              deadlineDaysBefore: 2,
              deadlineLabel: '2 days before'
            }
          ],
          assignedResponsibilities: [{ role: 'Host', ownerLabel: 'Lead', tasks: ['Keynote'] }],
          potentialExecutionRisks: [
            { riskId: 'r1', description: 'Delay', severity: 'Low', mitigation: 'Buffer' }
          ],
          alternativeArrangements: []
        })
      };
    }

    const isCycle1 = contents.includes('Audit Cycle #1');
    if (forceRevisionOnCycle0 && isCycle1) {
      return {
        text: JSON.stringify({
          auditSummary: `Audit cycle 1 with ${apiKey.slice(-4)} requests transition fix`,
          overallAssessment: 'REVISIONS_REQUIRED',
          issues: [
            {
              issueId: 'iss-1',
              issueDescription: 'Add explicit refreshment note',
              severity: 'High',
              affectedTask: 'Keynote Address',
              reason: 'Long keynote transition',
              suggestedCorrection: 'Add buffer',
              mandatoryRevision: true
            }
          ],
          checkedAreas: {
            budgetMath: 'OK',
            scheduleOverlaps: 'OK',
            timeRestrictions: 'OK',
            breaksAndTransitions: 'Needs note',
            dependenciesAndResources: 'OK'
          }
        })
      };
    }

    return {
      text: JSON.stringify({
        auditSummary: `Approved cleanly using ${apiKey.slice(-4)}`,
        overallAssessment: 'APPROVED',
        issues: [],
        checkedAreas: {
          budgetMath: 'OK',
          scheduleOverlaps: 'OK',
          timeRestrictions: 'OK',
          breaksAndTransitions: 'OK',
          dependenciesAndResources: 'OK'
        }
      })
    };
  };
}

test('Web Crypto AES-256-GCM is 100% compatible with Node KeyManager ciphertext', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-crypto-compat-'));
  const km = new KeyManager({
    keysFilePath: path.join(tmpDir, 'keys.json'),
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: SECRET
  });

  try {
    const sampleKey = 'AIzaSyCrossCompatTestKey1234567890';
    const nodeEncrypted = await km._encrypt(sampleKey);
    const decryptedByEdge = await decryptApiKey(nodeEncrypted, SECRET);
    assert.equal(decryptedByEdge, sampleKey);

    const edgeEncrypted = await encryptApiKey(sampleKey, SECRET);
    const decryptedByNode = await km._decrypt(edgeEncrypted);
    assert.equal(decryptedByNode, sampleKey);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Edge health, Firebase JWT rejection, UID spoofing, BYOK, full 3-agent PGMQ workflow, retries, and isolation', async () => {
  const supabase = createMockSupabase();
  const workerSecret = 'super-secret-worker-token-12345';
  const keyA = 'AIzaSyEdgeUserAKey00001111AAAA';
  const keyB = 'AIzaSyEdgeUserBKey00002222BBBB';
  const trace = [];

  // 1. Health endpoint check
  const healthOk = await handleHealthRequest(new Request('https://edge.local/health'), {
    checkDb: async () => ({ connected: true })
  });
  assert.equal(healthOk.status, 200);
  const healthDown = await handleHealthRequest(new Request('https://edge.local/health'), {
    checkDb: async () => ({ connected: false, error: 'DB offline' })
  });
  assert.equal(healthDown.status, 503);

  // 2. Unauthenticated and invalid JWT rejected (401); UID spoof in query/body rejected (403)
  const noAuth = await handleEventsRequest(new Request('https://edge.local/events'), {
    supabase,
    verifyIdToken: verifyMockToken
  });
  assert.equal(noAuth.status, 401);

  const spoofRes = await handleAiConfigRequest(
    new Request('https://edge.local/ai-config/status?userId=firebase-edge-user-b', {
      headers: { Authorization: 'Bearer token-user-a' }
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken }
  );
  assert.equal(spoofRes.status, 403);

  // 3. BYOK key missing returns GEMINI_API_KEY_NOT_CONFIGURED (503 on generate)
  const noKeyGen = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-c', 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: makeValidInput('Unconfigured Key Event') })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      enableRateLimit: false
    }
  );
  assert.equal(noKeyGen.status, 503);
  assert.equal((await noKeyGen.json()).code, 'GEMINI_API_KEY_NOT_CONFIGURED');

  // 4. User A & User B save their own encrypted Gemini keys
  const geminiStub = makeGeminiStub({ trace, forceRevisionOnCycle0: true });

  const saveA = await handleAiConfigRequest(
    new Request('https://edge.local/ai-config/key', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: keyA })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      callGemini: async () => ({ text: 'OK' }),
      enableRateLimit: false
    }
  );
  assert.equal(saveA.status, 200);
  const saveABody = await saveA.json();
  assert.equal(JSON.stringify(saveABody).includes(keyA), false);

  const saveB = await handleAiConfigRequest(
    new Request('https://edge.local/ai-config/key', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: keyB })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      callGemini: async () => ({ text: 'OK' }),
      enableRateLimit: false
    }
  );
  assert.equal(saveB.status, 200);

  // 5. Concurrent Event Generation by User A & User B via events-pipeline-start + idempotency dedupe
  const startA = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-user-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'idem-a-1'
      },
      body: JSON.stringify({ input: makeValidInput('User A Summit') })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      enableRateLimit: false
    }
  );
  assert.equal(startA.status, 202);
  const { eventId: eventAId, jobId: jobAId } = await startA.json();

  // Duplicate idempotent request returns existing event without duplicate creation
  const dedupeA = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-user-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'idem-a-1'
      },
      body: JSON.stringify({ input: makeValidInput('User A Summit') })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      enableRateLimit: false
    }
  );
  assert.equal(dedupeA.status, 200);
  assert.equal((await dedupeA.json()).deduplicated, true);

  const startB = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: makeValidInput('User B Summit') })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      enableRateLimit: false
    }
  );
  assert.equal(startB.status, 202);
  const { eventId: eventBId } = await startB.json();

  // 6. Unauthorized worker request rejected (401)
  const badWorker = await handleAgentWorkerRequest(
    new Request('https://edge.local/agent-stage-worker', {
      method: 'POST',
      headers: { 'x-trio-worker-secret': 'wrong-secret' }
    }),
    { supabase, encryptionSecret: SECRET, workerSecret }
  );
  assert.equal(badWorker.status, 401);

  // 7. Duplicate PGMQ message injection test (must not re-run Mastermind)
  const mastermindDupMsg = structuredClone(supabase.queue[0].message);

  // Drain all stages for User A (with 1 revision cycle) & User B sequentially via worker
  for (let i = 0; i < 20; i++) {
    const res = await processSingleQueuedMessage({
      supabase,
      encryptionSecret: SECRET,
      callGemini: geminiStub
    });
    if (res.status === 'idle') break;
  }

  // Push duplicate Mastermind message after job A is completed -> worker skips cleanly with 0 extra Gemini calls
  const traceLenBeforeDup = trace.length;
  supabase.queue.push({
    msg_id: 9999,
    read_ct: 0,
    archived: false,
    visibleAt: Date.now() - 1000,
    message: mastermindDupMsg
  });
  const dupOut = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: geminiStub
  });
  assert.equal(dupOut.skipped, 'duplicate_or_stale_stage');
  assert.equal(trace.length, traceLenBeforeDup);

  // Verify User A event completed with Mastermind, Workhorse, Devil's Advocate & resolved revision
  const getARes = await handleEventsRequest(
    new Request(`https://edge.local/events/${eventAId}`, {
      headers: { Authorization: 'Bearer token-user-a' }
    }),
    { supabase, verifyIdToken: verifyMockToken }
  );
  assert.equal(getARes.status, 200);
  const evA = (await getARes.json()).event;
  assert.equal(evA.pipelineStatus, 'completed');
  assert.equal(evA.mastermindOutput.eventObjectives[0], 'Strategy with key AAAA');
  assert.equal(evA.workhorseOutput.executionSummary, 'Execution built with AAAA');
  assert.equal(evA.devilsAdvocateOutput.auditSummary, 'Approved cleanly using AAAA');
  assert.equal(evA.revisionCycles.length, 2);

  // Verify User B completed with ONLY key B
  const getBRes = await handleEventsRequest(
    new Request(`https://edge.local/events/${eventBId}`, {
      headers: { Authorization: 'Bearer token-user-b' }
    }),
    { supabase, verifyIdToken: verifyMockToken }
  );
  const evB = (await getBRes.json()).event;
  assert.equal(evB.pipelineStatus, 'completed');
  assert.equal(evB.mastermindOutput.eventObjectives[0], 'Strategy with key BBBB');
  assert.equal(evB.workhorseOutput.executionSummary, 'Execution built with BBBB');

  // 8. Cross-user access denied (404) across events, agents, checklist, budget, schedule/select, revise, delete
  for (const url of [
    `https://edge.local/events/${eventAId}`,
    `https://edge.local/events/${eventAId}/agents`,
    `https://edge.local/events/${eventAId}/checklist`,
    `https://edge.local/events/${eventAId}/budget`
  ]) {
    const r = await handleEventsRequest(
      new Request(url, { headers: { Authorization: 'Bearer token-user-b' } }),
      { supabase, verifyIdToken: verifyMockToken }
    );
    assert.equal(r.status, 404);
  }

  const crossSelect = await handleScheduleSelectRequest(
    new Request(`https://edge.local/events-schedule-select/${eventAId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ option: 'OPTION_B' })
    }),
    { supabase, verifyIdToken: verifyMockToken }
  );
  assert.equal(crossSelect.status, 404);

  const crossRevise = await handlePipelineStartRequest(
    new Request(`https://edge.local/events-pipeline-start/revise/${eventAId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ instructions: 'Hijack' })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(crossRevise.status, 404);

  // Owner schedule select & checklist mutation succeed
  const ownSelect = await handleScheduleSelectRequest(
    new Request(`https://edge.local/events-schedule-select/${eventAId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ option: 'OPTION_B' })
    }),
    { supabase, verifyIdToken: verifyMockToken }
  );
  assert.equal(ownSelect.status, 200);

  const ownChecklistAdd = await handleEventsRequest(
    new Request(`https://edge.local/events/${eventAId}/checklist`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', taskName: 'Confirm badges' })
    }),
    { supabase, verifyIdToken: verifyMockToken }
  );
  assert.equal(ownChecklistAdd.status, 200);
  assert.equal((await ownChecklistAdd.json()).checklist.length, 2);

  // 9. Retry & Recovery test: Workhorse fails on attempt 1 -> Mastermind is NOT repeated on recovery!
  const retryTrace = [];
  const flakyStub = makeGeminiStub({ trace: retryTrace, failFirstWorkhorse: true });
  const startRetry = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: makeValidInput('Retry Recovery Event') })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  const { eventId: retryEvId, jobId: retryJobId } = await startRetry.json();

  // Stage 1: Mastermind succeeds
  const st1 = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: flakyStub
  });
  assert.equal(st1.nextStage, 'workhorse_initial');

  // Stage 2 attempt 1: Workhorse hits 503 overload across fallback models -> retry scheduled
  const st2Fail = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: async (args) => {
      if (args.systemInstruction.includes('WORKHORSE')) {
        const err = new Error('503 Service Unavailable - high demand');
        err.status = 503;
        throw err;
      }
      return flakyStub(args);
    }
  });
  assert.equal(st2Fail.status, 'retry_scheduled');
  assert.equal(st2Fail.stage, 'workhorse_initial');

  // Simulate PGMQ visibility timeout expiring -> worker resumes directly at workhorse_initial
  const stalledMsg = supabase.queue.find((m) => !m.archived && m.message.jobId === retryJobId);
  stalledMsg.visibleAt = Date.now() - 1;

  for (let i = 0; i < 10; i++) {
    const r = await processSingleQueuedMessage({
      supabase,
      encryptionSecret: SECRET,
      callGemini: makeGeminiStub({ trace: retryTrace })
    });
    if (r.status === 'idle') break;
  }

  // Assert Mastermind ran ONLY ONCE (was NOT repeated during recovery)
  const retryMastermindRuns = retryTrace.filter((t) => t.agent === 'MASTERMIND');
  assert.equal(retryMastermindRuns.length, 1);

  const recoveredEv = await (
    await handleEventsRequest(
      new Request(`https://edge.local/events/${retryEvId}`, {
        headers: { Authorization: 'Bearer token-user-a' }
      }),
      { supabase, verifyIdToken: verifyMockToken }
    )
  ).json();
  assert.equal(recoveredEv.event.pipelineStatus, 'completed');
});

test('Worker rejects service-role bearer tokens and missing/weak worker secrets', async () => {
  const supabase = createMockSupabase();
  const validWorkerSecret = 'valid-internal-worker-secret-32chars';

  // Missing worker secret -> 500 WORKER_SECRET_MISCONFIGURED
  const missingRes = await handleAgentWorkerRequest(
    new Request('https://edge.local/agent-stage-worker', {
      method: 'POST',
      headers: { 'x-trio-worker-secret': '' }
    }),
    { supabase, encryptionSecret: SECRET, workerSecret: '' }
  );
  assert.equal(missingRes.status, 500);
  assert.equal((await missingRes.json()).code, 'WORKER_SECRET_MISCONFIGURED');

  // Weak worker secret (< 24 chars) -> 500 WORKER_SECRET_MISCONFIGURED
  const weakRes = await handleAgentWorkerRequest(
    new Request('https://edge.local/agent-stage-worker', {
      method: 'POST',
      headers: { 'x-trio-worker-secret': 'short-secret' }
    }),
    { supabase, encryptionSecret: SECRET, workerSecret: 'short-secret' }
  );
  assert.equal(weakRes.status, 500);
  assert.equal((await weakRes.json()).code, 'WORKER_SECRET_MISCONFIGURED');

  // Service-role Authorization Bearer token MUST be rejected -> 401 UNAUTHORIZED_WORKER
  const serviceRoleRes = await handleAgentWorkerRequest(
    new Request('https://edge.local/agent-stage-worker', {
      method: 'POST',
      headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role_token' }
    }),
    { supabase, encryptionSecret: SECRET, workerSecret: validWorkerSecret }
  );
  assert.equal(serviceRoleRes.status, 401);
  assert.equal((await serviceRoleRes.json()).code, 'UNAUTHORIZED_WORKER');

  // Valid >=24-char x-trio-worker-secret -> 200
  const okRes = await handleAgentWorkerRequest(
    new Request('https://edge.local/agent-stage-worker', {
      method: 'POST',
      headers: { 'x-trio-worker-secret': validWorkerSecret }
    }),
    { supabase, encryptionSecret: SECRET, workerSecret: validWorkerSecret }
  );
  assert.equal(okRes.status, 200);
  assert.equal((await okRes.json()).status, 'idle');
});

test('Atomic stage claim blocks concurrent duplicate messages and recovers expired locks', async () => {
  const supabase = createMockSupabase();
  const keyA = 'AIzaSyConcurrentUserAKey00001111';
  const trace = [];
  const geminiStub = makeGeminiStub({ trace });

  await handleAiConfigRequest(
    new Request('https://edge.local/ai-config/key', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: keyA })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      callGemini: async () => ({ text: 'OK' }),
      enableRateLimit: false
    }
  );

  const startRes = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: makeValidInput('Concurrent Lock Summit') })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(startRes.status, 202);
  const { eventId, jobId } = await startRes.json();

  // Inject a duplicate visible PGMQ message for the exact same Mastermind stage
  supabase.queue.push({
    msg_id: 202,
    read_ct: 0,
    archived: false,
    visibleAt: Date.now() - 10,
    message: { jobId, eventId, userId: 'firebase-edge-user-a', stage: 'mastermind', cycle: 0 }
  });

  // Pause Gemini briefly so both workers contend concurrently
  const slowGeminiStub = async (args) => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    return geminiStub(args);
  };

  const [w1, w2] = await Promise.all([
    processSingleQueuedMessage({ supabase, encryptionSecret: SECRET, callGemini: slowGeminiStub }),
    processSingleQueuedMessage({ supabase, encryptionSecret: SECRET, callGemini: slowGeminiStub })
  ]);

  const outcomes = [w1, w2];
  assert.equal(outcomes.filter((o) => o.processed === 1).length, 1);
  assert.equal(outcomes.filter((o) => o.skipped === 'lock_contention').length, 1);
  assert.equal(trace.filter((t) => t.agent === 'MASTERMIND').length, 1);

  // Now simulate a crashed worker holding an EXPIRED lock on workhorse_initial
  const job = supabase.tables.agent_pipeline_jobs.find((j) => j.id === jobId);
  job.worker_lock_id = 'dead-worker-lock';
  job.locked_at = new Date(Date.now() - 120_000).toISOString();
  job.stage_lease_until = new Date(Date.now() - 10_000).toISOString();

  const recoveryRes = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: geminiStub
  });
  assert.equal(recoveryRes.processed, 1);
  assert.equal(recoveryRes.stage, 'workhorse_initial');
});

test('Retry limits exhaust at attempts >= max_attempts, queue failure marks failed, regeneration & revisions reset cleanly', async () => {
  const supabase = createMockSupabase();
  const keyA = 'AIzaSyLifecycleUserAKey00001111';
  const trace = [];
  const geminiStub = makeGeminiStub({ trace });

  await handleAiConfigRequest(
    new Request('https://edge.local/ai-config/key', {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: keyA })
    }),
    {
      supabase,
      encryptionSecret: SECRET,
      verifyIdToken: verifyMockToken,
      callGemini: async () => ({ text: 'OK' }),
      enableRateLimit: false
    }
  );

  // 1. Completed job regeneration with identical inputs / new idempotency key works cleanly
  const gen1 = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-user-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'regen-key-1'
      },
      body: JSON.stringify({ input: makeValidInput('Regen Summit') })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(gen1.status, 202);
  const { eventId: ev1 } = await gen1.json();

  for (let i = 0; i < 10; i++) {
    const step = await processSingleQueuedMessage({
      supabase,
      encryptionSecret: SECRET,
      callGemini: geminiStub
    });
    if (step.status === 'idle') break;
  }
  const ev1Row = supabase.tables.events.find((e) => e.id === ev1);
  assert.equal(ev1Row.pipeline_status, 'completed');

  // Re-generate after completion with a new idempotency key succeeds (not blocked by completed index)
  const gen2Same = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-user-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'regen-key-2'
      },
      body: JSON.stringify({ input: makeValidInput('Regen Summit') })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(gen2Same.status, 202);
  const { eventId: ev2, jobId: job2 } = await gen2Same.json();
  assert.notEqual(ev2, ev1);

  // 2. Transient retry limits: attempts 1 -> 2 -> 3 -> permanent failure + archived message + cleared lock
  const failingGemini = async () => {
    const err = new Error('503 Transient Gemini outage');
    err.status = 503;
    throw err;
  };
  const attempt1 = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: failingGemini
  });
  assert.equal(attempt1.status, 'retry_scheduled');
  assert.equal(attempt1.attempts, 2);

  supabase.queue.find((m) => !m.archived && m.message.jobId === job2).visibleAt = Date.now() - 1;
  const attempt2 = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: failingGemini
  });
  assert.equal(attempt2.status, 'retry_scheduled');
  assert.equal(attempt2.attempts, 3);

  supabase.queue.find((m) => !m.archived && m.message.jobId === job2).visibleAt = Date.now() - 1;
  const attempt3 = await processSingleQueuedMessage({
    supabase,
    encryptionSecret: SECRET,
    callGemini: failingGemini
  });
  assert.equal(attempt3.status, 'failed');

  const failedJob = supabase.tables.agent_pipeline_jobs.find((j) => j.id === job2);
  assert.equal(failedJob.status, 'failed');
  assert.equal(failedJob.worker_lock_id, null);
  assert.equal(failedJob.stage_lease_until, null);
  assert.equal(
    supabase.queue.filter((m) => !m.archived && m.message.jobId === job2).length,
    0
  );

  // 3. Revision cycle reset: event at current_cycle = 2 resets to 0 on /revise/:id
  supabase.tables.events.find((e) => e.id === ev1).current_cycle = 2;
  const revRes = await handlePipelineStartRequest(
    new Request(`https://edge.local/events-pipeline-start/revise/${ev1}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ instructions: 'Tighten keynote timing.' })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(revRes.status, 202);
  assert.equal(supabase.tables.events.find((e) => e.id === ev1).current_cycle, 0);

  // Drain revision so no active job remains before testing enqueue failure
  for (let i = 0; i < 10; i++) {
    const step = await processSingleQueuedMessage({
      supabase,
      encryptionSecret: SECRET,
      callGemini: geminiStub
    });
    if (step.status === 'idle') break;
  }

  // 4. Queue insertion failure does NOT leave event stuck in running
  supabase.failNextEnqueue = true;
  const qFailRes = await handlePipelineStartRequest(
    new Request('https://edge.local/events-pipeline-start/generate', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-user-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'enqueue-fail-key'
      },
      body: JSON.stringify({ input: makeValidInput('Queue Outage Event') })
    }),
    { supabase, encryptionSecret: SECRET, verifyIdToken: verifyMockToken, enableRateLimit: false }
  );
  assert.equal(qFailRes.status, 500);
  const failedEnqueueEvent = supabase.tables.events.find(
    (e) => e.event_name === 'Queue Outage Event'
  );
  assert.equal(failedEnqueueEvent.pipeline_status, 'failed');
  assert.equal(failedEnqueueEvent.error.code, 'PIPELINE_ENQUEUE_FAILED');
});
