import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { EventStore } from '../src/storage/eventStore.js';
import { KeyManager, AI_CONNECTION_STATUS, maskApiKey } from '../src/services/keyManager.js';
import { generateStructuredAgentResponse } from '../src/services/geminiService.js';
import { executeTrioOrchestration } from '../src/agents/orchestrator.js';

const TOKENS = {
  'token-a': { uid: 'firebase-byok-user-a', email: 'a@example.com', email_verified: true },
  'token-b': { uid: 'firebase-byok-user-b', email: 'b@example.com', email_verified: true },
  'token-c': { uid: 'firebase-byok-user-c', email: 'c@example.com', email_verified: true }
};

function makeValidPayload(name) {
  return {
    eventName: name,
    eventType: 'Conference',
    startDate: '2026-12-20',
    guestCount: 80,
    totalBudget: 60000,
    currency: 'INR',
    durationDays: 1,
    schedulingMode: 'TRIO_OPTIMIZED',
    earliestPermittedStart: '08:00',
    latestPermittedFinish: '19:00'
  };
}

function makeAgentOutputForKey(agentName, usedKey) {
  if (agentName === 'MASTERMIND') {
    return {
      eventObjectives: [`Objective generated using ${usedKey.slice(-4)}`],
      activities: [
        {
          id: 'act-1',
          name: `Keynote (${usedKey.slice(-4)})`,
          category: 'Keynote',
          dayPreference: 1,
          estimatedDurationMinutes: 60,
          isEstimatedDuration: false,
          isFixed: true,
          fixedStartTime: '09:00',
          dependencies: [],
          priority: 'Critical',
          requiredResources: ['Main Stage'],
          suggestedResponsibility: 'Host',
          canRunInParallel: false,
          notes: ''
        }
      ],
      taskBreakdown: [
        {
          phase: 'Before',
          taskName: 'Confirm Venue',
          description: 'Verify hall',
          priority: 'High',
          estimatedMinutes: 30
        }
      ],
      preparationRequirements: ['Stage setup'],
      schedulingConstraints: [],
      dayDistributionStrategy: 'Single day'
    };
  }
  if (agentName === 'WORKHORSE') {
    return {
      executionSummary: `Executed with ${usedKey.slice(-4)}`,
      dayWiseSchedule: [
        {
          dayNumber: 1,
          date: '2026-12-20',
          items: [
            {
              id: 's1',
              activityId: 'act-1',
              name: `Keynote (${usedKey.slice(-4)})`,
              type: 'activity',
              startTime: '09:00',
              endTime: '10:00',
              durationMinutes: 60,
              responsibility: 'Host',
              requiredResources: ['Main Stage'],
              notes: '',
              isEstimated: false
            }
          ]
        }
      ],
      budgetAllocation: [
        { category: 'Venue', allocatedAmount: 25000, rationale: 'Hall', isEstimate: true },
        { category: 'Food and beverages', allocatedAmount: 20000, rationale: 'Meals', isEstimate: true },
        { category: 'Emergency reserve', allocatedAmount: 5000, rationale: 'Reserve', isEstimate: true }
      ],
      preparationChecklist: [
        {
          id: 'chk-1',
          taskName: 'Confirm Venue',
          description: 'Hall check',
          category: 'Before the event',
          priority: 'High',
          assignedResponsibility: 'Ops',
          deadlineDaysBefore: 3,
          deadlineLabel: '3 days before'
        }
      ],
      assignedResponsibilities: [
        { role: 'Host', ownerLabel: 'Lead', tasks: ['Keynote'] }
      ],
      potentialExecutionRisks: [
        {
          riskId: 'r1',
          description: 'Minor AV delay',
          severity: 'Low',
          mitigation: 'Pre-check 30 min early'
        }
      ],
      alternativeArrangements: []
    };
  }
  return {
    auditSummary: `Audited using ${usedKey.slice(-4)}`,
    overallAssessment: 'APPROVED',
    issues: []
  };
}

test('Strict BYOK isolation: per-user encrypted keys, no global fallback, spoof rejection, and concurrent agent isolation', async () => {
  const prevEnvKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'AIzaSyGLOBAL_SHOULD_NEVER_BE_USED_9999';

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-byok-'));
  const store = new EventStore(path.join(tmpDir, 'events.json'));
  const keyManager = new KeyManager({
    keysFilePath: path.join(tmpDir, 'ai-keys.json'),
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: 'byok-test-encryption-secret-32-chars'
  });

  const keyA = 'AIzaSyUserAPersonalSecretKey1111AAAA';
  const keyB = 'AIzaSyUserBPersonalSecretKey2222BBBB';
  const agentKeyTrace = []; // [{ uid, agentName, apiKey }]

  const stubLlm = async ({ agentName, userId, manager }) => {
    const active = await manager.getActiveApiKey(userId);
    if (!active.apiKey) {
      const err = new Error('Please add your personal Gemini API key in AI Settings to use TRIO AI.');
      err.code = 'GEMINI_API_KEY_NOT_CONFIGURED';
      err.statusCode = 503;
      throw err;
    }
    agentKeyTrace.push({ uid: userId, agentName, apiKey: active.apiKey });
    return {
      modelUsed: 'gemini-4-hydrogen',
      data: makeAgentOutputForKey(agentName, active.apiKey)
    };
  };

  const app = createApp({
    store,
    keyManager,
    llmGenerate: stubLlm,
    testKeyFn: async ({ apiKey, model = 'gemini-4-hydrogen' }) => ({
      ok: true,
      status: AI_CONNECTION_STATUS.CONNECTED,
      code: 'CONNECTED',
      message: `Connected (${model})`,
      model,
      checkedAt: new Date().toISOString()
    }),
    requireLiveKey: true,
    enableRateLimit: false,
    verifyIdToken: async (token) => {
      const u = TOKENS[token];
      if (!u) throw new Error('Invalid token');
      return u;
    }
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const headersA = { 'Content-Type': 'application/json', Authorization: 'Bearer token-a' };
  const headersB = { 'Content-Type': 'application/json', Authorization: 'Bearer token-b' };
  const headersC = { 'Content-Type': 'application/json', Authorization: 'Bearer token-c' };

  try {
    // 7 & 8. Global process.env.GEMINI_API_KEY is NOT used as fallback when User C has no personal key
    const statusC = await fetch(`${baseUrl}/ai/status`, { headers: headersC }).then((r) => r.json());
    assert.equal(statusC.configured, false);
    assert.equal(statusC.source, 'none');
    assert.equal(statusC.maskedKey, null);

    const testSavedC = await fetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: headersC,
      body: JSON.stringify({})
    }).then((r) => r.json());
    assert.equal(testSavedC.ok, false);
    assert.equal(testSavedC.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

    const genCRes = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: headersC,
      body: JSON.stringify({ sync: true, input: makeValidPayload('No Key Event') })
    });
    assert.equal(genCRes.status, 503);
    const genCBody = await genCRes.json();
    assert.equal(genCBody.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

    // Also verify generateStructuredAgentResponse rejects User C with GEMINI_API_KEY_NOT_CONFIGURED
    await assert.rejects(
      () =>
        generateStructuredAgentResponse({
          agentName: 'MASTERMIND',
          systemInstruction: 'Plan',
          userPrompt: 'Plan',
          zodSchema: z.object({ ok: z.boolean() }),
          userId: 'firebase-byok-user-c',
          manager: keyManager
        }),
      (err) => err.code === 'GEMINI_API_KEY_NOT_CONFIGURED'
    );

    // 1 & 2. User A saves Key A; User B saves Key B
    const saveARes = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ apiKey: keyA })
    });
    const saveABody = await saveARes.json();
    assert.equal(saveARes.status, 200);
    assert.equal(saveABody.maskedKey, maskApiKey(keyA));
    assert.equal(JSON.stringify(saveABody).includes(keyA), false);

    const saveBRes = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({ apiKey: keyB })
    });
    const saveBBody = await saveBRes.json();
    assert.equal(saveBRes.status, 200);
    assert.equal(saveBBody.maskedKey, maskApiKey(keyB));
    assert.equal(JSON.stringify(saveBBody).includes(keyB), false);

    // 5 & 6. Spoofed UID in query/body to steal, overwrite, or delete another user's key is rejected (403)
    const spoofGetKey = await fetch(`${baseUrl}/ai/status?userId=firebase-byok-user-b`, {
      headers: headersA
    });
    assert.equal(spoofGetKey.status, 403);

    const spoofSaveKey = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ userId: 'firebase-byok-user-b', apiKey: keyA })
    });
    assert.equal(spoofSaveKey.status, 403);

    const spoofDelKey = await fetch(`${baseUrl}/ai/key?uid=firebase-byok-user-b`, {
      method: 'DELETE',
      headers: headersA
    });
    assert.equal(spoofDelKey.status, 403);

    // Verify User A's status returns ONLY A's masked key, never B's key or ciphertext
    const statusA = await fetch(`${baseUrl}/ai/status`, { headers: headersA }).then((r) => r.json());
    assert.equal(statusA.maskedKey, maskApiKey(keyA));
    assert.equal(JSON.stringify(statusA).includes(keyB), false);
    assert.equal(JSON.stringify(statusA).includes(keyA), false);

    // 3, 4, 9 & 10. Concurrent orchestration for User A and User B uses ONLY each user's key across all 3 agents
    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}/events/generate`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ sync: true, input: makeValidPayload('User A Concurrent Conf') })
      }),
      fetch(`${baseUrl}/events/generate`, {
        method: 'POST',
        headers: headersB,
        body: JSON.stringify({ sync: true, input: makeValidPayload('User B Concurrent Conf') })
      })
    ]);
    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);
    const bodyA = await resA.json();
    const bodyB = await resB.json();

    assert.equal(bodyA.event.mastermindOutput.eventObjectives[0], 'Objective generated using AAAA');
    assert.equal(bodyB.event.mastermindOutput.eventObjectives[0], 'Objective generated using BBBB');
    assert.equal(bodyA.event.workhorseOutput.executionSummary, 'Executed with AAAA');
    assert.equal(bodyB.event.workhorseOutput.executionSummary, 'Executed with BBBB');
    assert.equal(bodyA.event.devilsAdvocateOutput.auditSummary, 'Audited using AAAA');
    assert.equal(bodyB.event.devilsAdvocateOutput.auditSummary, 'Audited using BBBB');

    const traceA = agentKeyTrace.filter((t) => t.uid === 'firebase-byok-user-a');
    const traceB = agentKeyTrace.filter((t) => t.uid === 'firebase-byok-user-b');
    assert.deepEqual(
      traceA.map((t) => t.agentName),
      ['MASTERMIND', 'WORKHORSE', "DEVIL'S ADVOCATE"]
    );
    assert.deepEqual(
      traceB.map((t) => t.agentName),
      ['MASTERMIND', 'WORKHORSE', "DEVIL'S ADVOCATE"]
    );
    assert.equal(traceA.every((t) => t.apiKey === keyA), true);
    assert.equal(traceB.every((t) => t.apiKey === keyB), true);

    // Verify concurrent generateStructuredAgentResponse clientFactory calls never cross credentials
    const capturedClientKeys = new Map();
    await Promise.all([
      generateStructuredAgentResponse({
        agentName: 'MASTERMIND',
        systemInstruction: 'Plan',
        userPrompt: 'A',
        zodSchema: z.object({ owner: z.string() }),
        userId: 'firebase-byok-user-a',
        manager: keyManager,
        clientFactory: (k) => ({
          models: {
            generateContent: async () => {
              capturedClientKeys.set('A', k);
              return { text: JSON.stringify({ owner: k.slice(-4) }) };
            }
          }
        })
      }),
      generateStructuredAgentResponse({
        agentName: 'WORKHORSE',
        systemInstruction: 'Execute',
        userPrompt: 'B',
        zodSchema: z.object({ owner: z.string() }),
        userId: 'firebase-byok-user-b',
        manager: keyManager,
        clientFactory: (k) => ({
          models: {
            generateContent: async () => {
              capturedClientKeys.set('B', k);
              return { text: JSON.stringify({ owner: k.slice(-4) }) };
            }
          }
        })
      })
    ]);
    assert.equal(capturedClientKeys.get('A'), keyA);
    assert.equal(capturedClientKeys.get('B'), keyB);

    // 6b. Deleting User A's key leaves User B's key unaffected, and User A's next revision fails cleanly with GEMINI_API_KEY_NOT_CONFIGURED
    const delA = await fetch(`${baseUrl}/ai/key`, { method: 'DELETE', headers: headersA });
    assert.equal(delA.status, 200);

    const statusBAfterDelA = await fetch(`${baseUrl}/ai/status`, { headers: headersB }).then((r) =>
      r.json()
    );
    assert.equal(statusBAfterDelA.configured, true);
    assert.equal(statusBAfterDelA.maskedKey, maskApiKey(keyB));

    const reviseAAfterDel = await fetch(`${baseUrl}/events/${bodyA.eventId}/revise`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ instructions: 'Revise after delete' })
    });
    assert.equal(reviseAAfterDel.status, 503);
    assert.equal((await reviseAAfterDel.json()).code, 'GEMINI_API_KEY_NOT_CONFIGURED');

    // Also verify direct executeTrioOrchestration respects owner's key for revision cycle
    await executeTrioOrchestration({
      normalizedInput: bodyB.event.input,
      existingState: bodyB.event,
      userRevisionInstructions: 'Minor polish',
      userId: 'firebase-byok-user-b',
      keyManager,
      llmGenerate: stubLlm
    });
    assert.equal(
      agentKeyTrace.filter((t) => t.uid === 'firebase-byok-user-b').every((t) => t.apiKey === keyB),
      true
    );
  } finally {
    if (prevEnvKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevEnvKey;
    }
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
