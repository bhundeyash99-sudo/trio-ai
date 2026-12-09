import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createApp } from '../src/app.js';
import { EventStore } from '../src/storage/eventStore.js';
import { KeyManager } from '../src/services/keyManager.js';

async function startTestServer(options = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-ai-test-'));
  const store = new EventStore(path.join(tmpDir, 'events.json'));
  const keyManager = new KeyManager({
    keysFilePath: path.join(tmpDir, 'ai-keys.json'),
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: 'test-isolation-secret-32-chars-min'
  });
  const app = createApp({
    store,
    keyManager,
    enableRateLimit: false,
    ...options
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api`;
  return {
    baseUrl,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test('API returns 503 when Gemini API key is missing for live generation', async () => {
  const { baseUrl, close } = await startTestServer({ requireLiveKey: true });
  try {
    const res = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventName: 'Key Missing Event',
        eventType: 'Workshop',
        startDate: '2026-12-09',
        guestCount: 50,
        totalBudget: 20000,
        currency: 'INR',
        durationDays: 1,
        schedulingMode: 'TRIO_OPTIMIZED',
        earliestPermittedStart: '08:00',
        latestPermittedFinish: '18:00'
      })
    });
    const body = await res.json();
    // Only asserts 503 if GEMINI_API_KEY isn't exported in test shell
    if (!process.env.GEMINI_API_KEY) {
      assert.equal(res.status, 503);
      assert.equal(body.code, 'MISSING_GEMINI_API_KEY');
    }
  } finally {
    await close();
  }
});

test('Full multi-agent orchestration, revision resolution, schedule selection, and checklist CRUD', async () => {
  let workhorseCalls = 0;
  let daCalls = 0;

  const stubLlm = async ({ agentName }) => {
    if (agentName === 'MASTERMIND') {
      return {
        modelUsed: 'test-stub',
        data: {
          eventObjectives: ['Run a smooth 2-day workshop'],
          activities: [
            {
              id: 'act-1',
              name: 'Opening & Orientation',
              category: 'Plenary',
              dayPreference: 1,
              estimatedDurationMinutes: 60,
              isEstimatedDuration: false,
              isFixed: true,
              fixedStartTime: '09:30',
              dependencies: [],
              priority: 'Critical',
              requiredResources: ['Main Hall'],
              suggestedResponsibility: 'Host Lead',
              canRunInParallel: false,
              notes: ''
            },
            {
              id: 'act-2',
              name: 'Build Sprint',
              category: 'Workshop',
              dayPreference: 2,
              estimatedDurationMinutes: 120,
              isEstimatedDuration: true,
              isFixed: false,
              fixedStartTime: null,
              dependencies: ['act-1'],
              priority: 'High',
              requiredResources: ['Main Hall'],
              suggestedResponsibility: 'Mentor Team',
              canRunInParallel: false,
              notes: ''
            }
          ],
          taskBreakdown: [],
          preparationRequirements: ['Projector check'],
          schedulingConstraints: ['08:00-18:00 hard limits'],
          dayDistributionStrategy: 'Spread across 2 consecutive days'
        }
      };
    }

    if (agentName === 'WORKHORSE') {
      workhorseCalls++;
      const isRevised = workhorseCalls > 1;
      return {
        modelUsed: 'test-stub',
        data: {
          executionSummary: isRevised ? 'Revised plan with reserve' : 'Initial draft',
          dayWiseSchedule: [
            {
              dayNumber: 1,
              date: '2026-12-09',
              items: [
                {
                  id: 's1',
                  name: 'Setup',
                  type: 'setup',
                  startTime: '09:00',
                  endTime: '09:30',
                  durationMinutes: 30,
                  responsibility: 'Ops',
                  requiredResources: ['Main Hall'],
                  notes: '',
                  isEstimated: false
                },
                {
                  id: 'a1',
                  activityId: 'act-1',
                  name: 'Opening & Orientation',
                  type: 'activity',
                  startTime: '09:30',
                  endTime: '10:30',
                  durationMinutes: 60,
                  responsibility: 'Host Lead',
                  requiredResources: ['Main Hall'],
                  notes: '',
                  isEstimated: false
                },
                {
                  id: 'b1',
                  name: 'Lunch Break',
                  type: 'break',
                  startTime: '12:30',
                  endTime: '13:15',
                  durationMinutes: 45,
                  responsibility: 'Catering',
                  requiredResources: ['Dining'],
                  notes: '',
                  isEstimated: false
                }
              ]
            },
            {
              dayNumber: 2,
              date: '2026-12-10',
              items: [
                {
                  id: 'a2',
                  activityId: 'act-2',
                  name: 'Build Sprint',
                  type: 'activity',
                  startTime: '10:00',
                  endTime: '12:00',
                  durationMinutes: 120,
                  responsibility: 'Mentor Team',
                  requiredResources: ['Main Hall'],
                  notes: '',
                  isEstimated: true
                }
              ]
            }
          ],
          budgetAllocation: isRevised
            ? [
                { category: 'Venue', allocatedAmount: 40000, rationale: 'Hall', isEstimate: true },
                { category: 'Food and beverages', allocatedAmount: 40000, rationale: 'Meals', isEstimate: true },
                { category: 'Emergency reserve', allocatedAmount: 10000, rationale: '10% buffer', isEstimate: true }
              ]
            : [
                { category: 'Venue', allocatedAmount: 120000, rationale: 'Overspent draft', isEstimate: true }
              ],
          preparationChecklist: [
            {
              id: 'chk-1',
              taskName: 'Confirm AV equipment',
              description: 'Mic and projector test',
              category: 'Before the event',
              priority: 'High',
              assignedResponsibility: 'Tech Lead',
              deadlineDaysBefore: 2,
              deadlineLabel: '2 days before'
            }
          ],
          assignedResponsibilities: [
            { role: 'Host Lead', ownerLabel: 'Coordinator', tasks: ['Opening & Orientation'] }
          ],
          potentialExecutionRisks: [],
          alternativeArrangements: ['Backup projector ready']
        }
      };
    }

    // DEVIL'S ADVOCATE
    daCalls++;
    if (daCalls === 1) {
      return {
        modelUsed: 'test-stub',
        data: {
          auditSummary: 'Budget overspent in cycle 1.',
          overallAssessment: 'CRITICAL_CONCERNS',
          issues: [
            {
              issueId: 'DA-01',
              issueDescription: 'Venue allocation exceeds total budget.',
              severity: 'Critical',
              affectedTask: 'Budget Allocation',
              reason: '120000 > 100000',
              suggestedCorrection: 'Reduce venue cost and add emergency reserve.',
              mandatoryRevision: true
            }
          ]
        }
      };
    }

    return {
      modelUsed: 'test-stub',
      data: {
        auditSummary: 'All previous issues resolved.',
        overallAssessment: 'APPROVED',
        issues: []
      }
    };
  };

  const { baseUrl, close } = await startTestServer({
    llmGenerate: stubLlm,
    requireLiveKey: false
  });

  try {
    const genRes = await fetch(`${baseUrl}/events/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sync: true,
        input: {
          eventName: 'AI Build Bootcamp',
          eventType: 'Workshop',
          startDate: '2026-12-09',
          guestCount: 80,
          totalBudget: 100000,
          currency: 'INR',
          durationDays: 2,
          schedulingMode: 'USER_DEFINED',
          preferredStartTime: '09:00',
          preferredEndTime: '17:00',
          earliestPermittedStart: '08:00',
          latestPermittedFinish: '18:00',
          fixedActivities: [
            { name: 'Opening & Orientation', dayNumber: 1, startTime: '09:30', durationMinutes: 60 }
          ]
        }
      })
    });

    assert.equal(genRes.status, 200);
    const { eventId, event } = await genRes.json();
    assert.equal(event.pipelineStatus, 'completed');
    assert.equal(workhorseCalls, 2);
    assert.equal(daCalls, 2);
    assert.equal(event.resolvedIssues.length, 1);
    assert.equal(event.unresolvedIssues.length, 0);
    assert.equal(event.verification.verificationStatus, 'VERIFIED');

    // Select Option B and verify re-validation
    const selRes = await fetch(`${baseUrl}/events/${eventId}/schedule/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ option: 'OPTION_B' })
    });
    assert.equal(selRes.status, 200);
    const selBody = await selRes.json();
    assert.equal(selBody.event.selectedScheduleOption, 'OPTION_B');

    // Checklist CRUD: add + toggle
    const addRes = await fetch(`${baseUrl}/events/${eventId}/checklist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add',
        taskName: 'Print badges',
        category: 'Before the event',
        priority: 'Medium',
        assignedResponsibility: 'Registration Desk'
      })
    });
    assert.equal(addRes.status, 200);
    const addBody = await addRes.json();
    assert.equal(addBody.checklist.length, 2);

    const toggleRes = await fetch(`${baseUrl}/events/${eventId}/checklist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle',
        taskId: addBody.checklist[1].id
      })
    });
    const toggleBody = await toggleRes.json();
    assert.equal(toggleBody.progress.completed, 1);
    assert.equal(toggleBody.progress.percentage, 50);
  } finally {
    await close();
  }
});

test('Root /health endpoint and SPA static fallback work in combined deployment mode', async () => {
  const distTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-ai-dist-'));
  await fs.writeFile(
    path.join(distTmp, 'index.html'),
    '<!doctype html><html><body>TRIO_SPA_OK</body></html>',
    'utf-8'
  );

  const { baseUrl, close } = await startTestServer({
    serveFrontend: true,
    frontendDistDir: distTmp
  });
  const rootOrigin = baseUrl.replace(/\/api$/, '');
  try {
    const healthRes = await fetch(`${rootOrigin}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.database.connected, true);

    const spaRes = await fetch(`${rootOrigin}/events/abc-123`);
    assert.equal(spaRes.status, 200);
    const html = await spaRes.text();
    assert.ok(html.includes('TRIO_SPA_OK'));

    const missingApiRes = await fetch(`${baseUrl}/non-existent-endpoint`);
    assert.equal(missingApiRes.status, 404);
  } finally {
    await close();
    await fs.rm(distTmp, { recursive: true, force: true });
  }
});
