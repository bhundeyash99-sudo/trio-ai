import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createApp } from '../src/app.js';
import { EventStore } from '../src/storage/eventStore.js';
import { KeyManager, AI_CONNECTION_STATUS } from '../src/services/keyManager.js';
import { executeTrioOrchestration } from '../src/agents/orchestrator.js';

const TOKEN_TO_USER = {
  'token-user-a': { uid: 'firebase-uid-user-a', email: 'userA@gmail.com', email_verified: true },
  'token-user-b': { uid: 'firebase-uid-user-b', email: 'userB@gmail.com', email_verified: true }
};

async function startIsolatedServer({ initialEvents = {}, ...options } = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-ai-isolation-'));
  const eventsPath = path.join(tmpDir, 'events.json');
  await fs.writeFile(eventsPath, JSON.stringify({ events: initialEvents }, null, 2), 'utf-8');

  const store = new EventStore(eventsPath);
  const keyManager = new KeyManager({
    keysFilePath: path.join(tmpDir, 'ai-keys.json'),
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: 'test-isolation-secret-32-chars-min'
  });

  const stubLlm = async ({ agentName }) => {
    if (agentName === 'MASTERMIND') {
      return {
        modelUsed: 'test-stub',
        data: {
          eventObjectives: ['Private objective'],
          activities: [
            {
              id: 'act-1',
              name: 'Opening Session',
              category: 'Keynote',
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
              taskName: 'Confirm Main Hall',
              description: 'Verify hall booking',
              category: 'Before the event',
              priority: 'High',
              assignedResponsibility: 'Logistics',
              deadlineDaysBefore: 5
            }
          ],
          preparationRequirements: ['AV check'],
          schedulingConstraints: [],
          dayDistributionStrategy: 'Single day'
        }
      };
    }
    if (agentName === 'WORKHORSE') {
      return {
        modelUsed: 'test-stub',
        data: {
          executionSummary: 'Private event plan',
          dayWiseSchedule: [
            {
              dayNumber: 1,
              date: '2026-12-10',
              items: [
                {
                  id: 'a1',
                  activityId: 'act-1',
                  name: 'Opening Session',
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
            { category: 'Venue', allocatedAmount: 20000, rationale: 'Hall rental', isEstimate: true },
            { category: 'Emergency reserve', allocatedAmount: 5000, rationale: 'Reserve', isEstimate: true }
          ],
          preparationChecklist: [
            {
              id: 'chk-1',
              taskName: 'Confirm Main Hall',
              description: 'Verify hall booking',
              category: 'Before the event',
              priority: 'High',
              assignedResponsibility: 'Logistics',
              deadlineDaysBefore: 5,
              deadlineLabel: '5 days before'
            }
          ],
          assignedResponsibilities: [
            { role: 'Host', ownerLabel: 'Coordinator', tasks: ['Opening Session'] }
          ],
          potentialExecutionRisks: [],
          alternativeArrangements: []
        }
      };
    }
    return {
      modelUsed: 'test-stub',
      data: {
        auditSummary: 'All clear.',
        overallAssessment: 'APPROVED',
        issues: []
      }
    };
  };

  const stubTestKey = async ({ apiKey, model = 'gemini-4-hydrogen' }) => ({
    ok: true,
    status: AI_CONNECTION_STATUS.CONNECTED,
    code: 'CONNECTED',
    message: `Connected (${apiKey.slice(0, 4)}...)`,
    model,
    checkedAt: new Date().toISOString()
  });

  const app = createApp({
    store,
    keyManager,
    llmGenerate: stubLlm,
    testKeyFn: stubTestKey,
    requireLiveKey: false,
    enableRateLimit: false,
    verifyIdToken: async (token) => {
      const user = TOKEN_TO_USER[token];
      if (!user) throw new Error('Invalid token');
      return user;
    },
    ...options
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  return {
    baseUrl,
    store,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test('Unauthenticated and invalid-token requests are rejected with 401 across protected endpoints', async () => {
  const { baseUrl, close } = await startIsolatedServer();
  try {
    const endpoints = [
      ['GET', '/events'],
      ['POST', '/events/generate'],
      ['GET', '/events/ev-1234'],
      ['DELETE', '/events/ev-1234'],
      ['GET', '/events/ev-1234/agents'],
      ['POST', '/events/ev-1234/revise'],
      ['POST', '/events/ev-1234/schedule/select'],
      ['POST', '/events/ev-1234/checklist'],
      ['GET', '/ai/status'],
      ['PUT', '/ai/models'],
      ['POST', '/ai/key'],
      ['DELETE', '/ai/key']
    ];

    for (const [method, endpoint] of endpoints) {
      const noAuthRes = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(noAuthRes.status, 401, `${method} ${endpoint} without token must return 401`);

      const badAuthRes = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { Authorization: 'Bearer forged-or-expired-token' }
      });
      assert.equal(badAuthRes.status, 401, `${method} ${endpoint} with invalid token must return 401`);
    }

    // /health remains accessible without user token and does not leak private AI key status
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.geminiConfigured, undefined);
  } finally {
    await close();
  }
});

test('Complete user-wise data isolation between User A and User B, including legacy unowned records', async () => {
  const legacyEvent = {
    id: 'legacy-unowned-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    input: {
      eventName: 'Legacy Unowned Event',
      eventType: 'Workshop',
      startDate: '2026-12-10',
      eventDates: ['2026-12-10'],
      durationDays: 1,
      guestCount: 20,
      totalBudget: 10000,
      currency: 'USD'
    },
    pipelineStatus: 'completed',
    checklist: []
  };

  const { baseUrl, store, close } = await startIsolatedServer({
    initialEvents: { [legacyEvent.id]: legacyEvent }
  });

  const headersA = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer token-user-a'
  };
  const headersB = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer token-user-b'
  };

  try {
    // 1. Reject spoofed userId in request body or query params with HTTP 403
    const spoofBodyRes = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        sync: true,
        userId: 'firebase-uid-user-b',
        input: {
          eventName: 'Spoof Attempt',
          eventType: 'Conference',
          startDate: '2026-12-10',
          guestCount: 80,
          totalBudget: 50000,
          currency: 'INR',
          durationDays: 1,
          schedulingMode: 'TRIO_OPTIMIZED',
          earliestPermittedStart: '08:00',
          latestPermittedFinish: '18:00'
        }
      })
    });
    assert.equal(spoofBodyRes.status, 403);

    const spoofQueryRes = await fetch(`${baseUrl}/ai/status?user_id=firebase-uid-user-b`, {
      headers: headersA
    });
    assert.equal(spoofQueryRes.status, 403);

    // 1b. User A creates an event cleanly -> backend assigns verified UID
    const createRes = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        sync: true,
        input: {
          eventName: 'User A Private Summit',
          eventType: 'Conference',
          startDate: '2026-12-10',
          guestCount: 80,
          totalBudget: 50000,
          currency: 'INR',
          durationDays: 1,
          schedulingMode: 'TRIO_OPTIMIZED',
          earliestPermittedStart: '08:00',
          latestPermittedFinish: '18:00'
        }
      })
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.event.userId, 'firebase-uid-user-a');
    const eventAId = created.eventId;

    // 2. User B also creates an independent event
    const createBRes = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({
        sync: true,
        input: {
          eventName: 'User B Private Hackathon',
          eventType: 'Hackathon',
          startDate: '2026-12-12',
          guestCount: 60,
          totalBudget: 40000,
          currency: 'INR',
          durationDays: 1,
          schedulingMode: 'TRIO_OPTIMIZED',
          earliestPermittedStart: '08:00',
          latestPermittedFinish: '20:00'
        }
      })
    });
    assert.equal(createBRes.status, 200);
    const createdB = await createBRes.json();
    assert.equal(createdB.event.userId, 'firebase-uid-user-b');
    const eventBId = createdB.eventId;

    // 3. User A sees only User A's event; User B sees only User B's event (never legacy unowned)
    const listARes = await fetch(`${baseUrl}/events`, { headers: headersA });
    assert.equal(listARes.status, 200);
    const listABody = await listARes.json();
    assert.equal(listABody.events.length, 1);
    assert.equal(listABody.events[0].id, eventAId);

    const listBRes = await fetch(`${baseUrl}/events`, { headers: headersB });
    assert.equal(listBRes.status, 200);
    const listBBody = await listBRes.json();
    assert.equal(listBBody.events.length, 1);
    assert.equal(listBBody.events[0].id, eventBId);

    // 4. Cross-user GET /events/:id, /agents, /checklist (tasks), and /budget are rejected with 404
    const crossGet = await fetch(`${baseUrl}/events/${eventAId}`, { headers: headersB });
    assert.equal(crossGet.status, 404);
    const crossAgents = await fetch(`${baseUrl}/events/${eventAId}/agents`, { headers: headersB });
    assert.equal(crossAgents.status, 404);
    const crossTasks = await fetch(`${baseUrl}/events/${eventAId}/checklist`, { headers: headersB });
    assert.equal(crossTasks.status, 404);
    const crossBudget = await fetch(`${baseUrl}/events/${eventAId}/budget`, { headers: headersB });
    assert.equal(crossBudget.status, 404);

    // Symmetric check: User A cannot access User B's tasks, budget, or AI results
    assert.equal((await fetch(`${baseUrl}/events/${eventBId}/checklist`, { headers: headersA })).status, 404);
    assert.equal((await fetch(`${baseUrl}/events/${eventBId}/budget`, { headers: headersA })).status, 404);
    assert.equal((await fetch(`${baseUrl}/events/${eventBId}/agents`, { headers: headersA })).status, 404);

    // Owner CAN access own /checklist and /budget endpoints
    const ownTasks = await fetch(`${baseUrl}/events/${eventAId}/checklist`, { headers: headersA });
    assert.equal(ownTasks.status, 200);
    const ownBudget = await fetch(`${baseUrl}/events/${eventAId}/budget`, { headers: headersA });
    assert.equal(ownBudget.status, 200);

    // 5. Cross-user update (revise, schedule/select, checklist) and delete are rejected with 404
    const crossRevise = await fetch(`${baseUrl}/events/${eventAId}/revise`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({ instructions: 'Hijack' })
    });
    assert.equal(crossRevise.status, 404);

    const crossSchedule = await fetch(`${baseUrl}/events/${eventAId}/schedule/select`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({ option: 'OPTION_B' })
    });
    assert.equal(crossSchedule.status, 404);

    const crossChecklist = await fetch(`${baseUrl}/events/${eventAId}/checklist`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({ action: 'add', taskName: 'Unauthorized task' })
    });
    assert.equal(crossChecklist.status, 404);

    const crossDelete = await fetch(`${baseUrl}/events/${eventAId}`, {
      method: 'DELETE',
      headers: headersB
    });
    assert.equal(crossDelete.status, 404);

    // 6. Verify User A's event is still intact and owned by User A
    const verifyARes = await fetch(`${baseUrl}/events/${eventAId}`, { headers: headersA });
    assert.equal(verifyARes.status, 200);
    const verifyABody = await verifyARes.json();
    assert.equal(verifyABody.event.input.eventName, 'User A Private Summit');

    // 7. Verify User A's Gemini API key & model preferences are isolated from User B
    const saveKeyARes = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        apiKey: 'AIzaSyUserAPrivateKey1234567890',
        model: 'gemini-3.8-flash'
      })
    });
    assert.equal(saveKeyARes.status, 200);

    const statusBRes = await fetch(`${baseUrl}/ai/status`, { headers: headersB });
    assert.equal(statusBRes.status, 200);
    const statusB = await statusBRes.json();
    assert.equal(statusB.configured, false);
    assert.equal(statusB.maskedKey, null);

    // 8. Legacy unowned event is preserved in storage (not deleted, not reassigned)
    const rawList = await store._ensureLoaded();
    assert.ok(rawList.events[legacyEvent.id]);
    assert.equal(rawList.events[legacyEvent.id].userId, undefined);

    // 9. Pipeline job ownership & AI orchestration isolation
    const jobs = Object.values(rawList.jobs || {});
    assert.ok(jobs.length >= 2);
    const jobOwnedByA = jobs.find((j) => j.eventId === eventAId);
    assert.equal(jobOwnedByA.userId, 'firebase-uid-user-a');
    assert.equal(await store.getPipelineJob(jobOwnedByA.id, 'firebase-uid-user-b'), null);
    assert.ok(await store.getPipelineJob(jobOwnedByA.id, 'firebase-uid-user-a'));

    await assert.rejects(
      () => executeTrioOrchestration({ normalizedInput: {}, userId: '' }),
      (err) => err.code === 'ORCHESTRATION_UNAUTHORIZED'
    );
    await assert.rejects(
      () =>
        executeTrioOrchestration({
          normalizedInput: verifyABody.event.input,
          existingState: verifyABody.event,
          userId: 'firebase-uid-user-b'
        }),
      (err) => err.code === 'FORBIDDEN'
    );
  } finally {
    await close();
  }
});
