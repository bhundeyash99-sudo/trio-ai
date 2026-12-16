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
    verifyIdToken: async (token) => ({
      uid: token || 'test-user-a',
      email: 'test@example.com',
      email_verified: true
    }),
    ...options
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api`;
  const authFetch = (url, init = {}) =>
    fetch(url, {
      ...init,
      headers: {
        Authorization: 'Bearer test-user-a',
        ...(init.headers || {})
      }
    });
  return {
    baseUrl,
    authFetch,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test('API returns 503 when Gemini API key is missing for live generation', async () => {
  const { baseUrl, authFetch, close } = await startTestServer({ requireLiveKey: true });
  try {
    const res = await authFetch(`${baseUrl}/events/generate`, {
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

  const { baseUrl, authFetch, close } = await startTestServer({
    llmGenerate: stubLlm,
    requireLiveKey: false
  });

  try {
    const genRes = await authFetch(`${baseUrl}/events/generate`, {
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
    const selRes = await authFetch(`${baseUrl}/events/${eventId}/schedule/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ option: 'OPTION_B' })
    });
    assert.equal(selRes.status, 200);
    const selBody = await selRes.json();
    assert.equal(selBody.event.selectedScheduleOption, 'OPTION_B');

    // Checklist CRUD: add + toggle
    const addRes = await authFetch(`${baseUrl}/events/${eventId}/checklist`, {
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

    const toggleRes = await authFetch(`${baseUrl}/events/${eventId}/checklist`, {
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

  const { baseUrl, authFetch, close } = await startTestServer({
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

    const missingApiRes = await authFetch(`${baseUrl}/non-existent-endpoint`);
    assert.equal(missingApiRes.status, 404);
  } finally {
    await close();
    await fs.rm(distTmp, { recursive: true, force: true });
  }
});

test('API validates event IDs, prevents concurrent revisions (409), preserves partial state on Workhorse failure, and enforces 3-cycle cap', async () => {
  // Helper payload
  const basePayload = {
    sync: true,
    input: {
      eventName: 'Reliability & Edge Audit',
      eventType: 'Conference',
      startDate: '2026-12-09',
      guestCount: 120,
      totalBudget: 100000,
      currency: 'INR',
      durationDays: 1,
      schedulingMode: 'USER_DEFINED',
      preferredStartTime: '09:00',
      preferredEndTime: '17:00',
      earliestPermittedStart: '08:00',
      latestPermittedFinish: '18:00'
    }
  };

  // 1. Mid-pipeline failure: Mastermind succeeds, Workhorse throws with raw key in error
  const leakedKey = 'AIzaSyShouldNeverAppearInEventErrors123';
  const workhorseFailLlm = async ({ agentName }) => {
    if (agentName === 'MASTERMIND') {
      return {
        modelUsed: 'test-stub',
        data: {
          eventObjectives: ['Preserved strategic objective'],
          activities: [
            {
              id: 'a1',
              name: 'Keynote',
              category: 'Plenary',
              dayPreference: 1,
              estimatedDurationMinutes: 60,
              isEstimatedDuration: false,
              isFixed: false,
              fixedStartTime: null,
              dependencies: [],
              priority: 'Critical',
              requiredResources: ['Stage'],
              suggestedResponsibility: 'Lead',
              canRunInParallel: false,
              notes: ''
            }
          ],
          taskBreakdown: [],
          preparationRequirements: [],
          schedulingConstraints: [],
          dayDistributionStrategy: 'Single day'
        }
      };
    }
    throw new Error(`Upstream failed for key ${leakedKey}`);
  };

  const srv1 = await startTestServer({ llmGenerate: workhorseFailLlm, requireLiveKey: false });
  try {
    // Malformed event ID -> 400
    const badIdRes = await srv1.authFetch(`${srv1.baseUrl}/events/bad!id%20here`);
    assert.equal(badIdRes.status, 400);
    const badIdBody = await badIdRes.json();
    assert.equal(badIdBody.code, 'VALIDATION_ERROR');

    // Trigger Workhorse failure -> returns redacted error & preserves partial Mastermind state in store
    const failGenRes = await srv1.authFetch(`${srv1.baseUrl}/events/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    });
    assert.equal(failGenRes.status, 500);
    const failErrBody = await failGenRes.json();
    assert.equal(JSON.stringify(failErrBody).includes(leakedKey), false);

    const listRes = await srv1.authFetch(`${srv1.baseUrl}/events`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const failedId = listBody.events[0].id;
    const detailRes = await srv1.authFetch(`${srv1.baseUrl}/events/${failedId}`);
    assert.equal(detailRes.status, 200);
    const { event: failedEvent } = await detailRes.json();
    assert.equal(failedEvent.pipelineStatus, 'failed');
    assert.equal(failedEvent.agentStatuses.mastermind, 'Completed');
    assert.equal(failedEvent.agentStatuses.workhorse, 'Failed');
    assert.ok(failedEvent.mastermindOutput?.eventObjectives?.includes('Preserved strategic objective'));
  } finally {
    await srv1.close();
  }

  // 2. 3-cycle revision cap + unresolved critical issues prevent VERIFIED + concurrent 409 lock + budget edit rerun
  let whRuns = 0;
  let daRuns = 0;
  let releaseHold;
  let holdSecondRevision = false;

  const persistentCritLlm = async ({ agentName }) => {
    if (agentName === 'MASTERMIND') {
      return {
        modelUsed: 'test-stub',
        data: {
          eventObjectives: ['Cap check objective'],
          activities: [
            {
              id: 'a1',
              name: 'Opening Keynote',
              category: 'Plenary',
              dayPreference: 1,
              estimatedDurationMinutes: 60,
              isEstimatedDuration: false,
              isFixed: false,
              fixedStartTime: null,
              dependencies: [],
              priority: 'Critical',
              requiredResources: ['Stage'],
              suggestedResponsibility: 'Host',
              canRunInParallel: false,
              notes: ''
            }
          ],
          taskBreakdown: [],
          preparationRequirements: [],
          schedulingConstraints: [],
          dayDistributionStrategy: 'Single day'
        }
      };
    }
    if (agentName === 'WORKHORSE') {
      if (holdSecondRevision) {
        await new Promise((resolve) => {
          releaseHold = resolve;
        });
      }
      whRuns++;
      return {
        modelUsed: 'test-stub',
        data: {
          executionSummary: `Run ${whRuns}`,
          dayWiseSchedule: [
            {
              dayNumber: 1,
              date: '2026-12-09',
              items: [
                {
                  id: 'k1',
                  activityId: 'a1',
                  name: 'Opening Keynote',
                  type: 'activity',
                  startTime: '09:00',
                  endTime: '10:00',
                  durationMinutes: 60,
                  responsibility: 'Host',
                  requiredResources: ['Stage'],
                  notes: '',
                  isEstimated: false
                }
              ]
            }
          ],
          budgetAllocation: [
            { category: 'Venue', allocatedAmount: 50000, rationale: 'Hall', isEstimate: true },
            { category: 'Emergency reserve', allocatedAmount: 10000, rationale: 'Reserve', isEstimate: true }
          ],
          preparationChecklist: [],
          assignedResponsibilities: [],
          potentialExecutionRisks: [],
          alternativeArrangements: []
        }
      };
    }
    daRuns++;
    return {
      modelUsed: 'test-stub',
      data: {
        auditSummary: 'Critical issue persists.',
        overallAssessment: 'CRITICAL_CONCERNS',
        issues: [
          {
            issueId: 'CRIT-PERSIST',
            issueDescription: 'Backup generator missing for stage power.',
            severity: 'Critical',
            affectedTask: 'Power Backup',
            reason: 'Risk of outage',
            suggestedCorrection: 'Add backup generator to equipment plan.',
            mandatoryRevision: true
          }
        ]
      }
    };
  };

  const srv2 = await startTestServer({ llmGenerate: persistentCritLlm, requireLiveKey: false });
  try {
    const capRes = await srv2.authFetch(`${srv2.baseUrl}/events/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    });
    assert.equal(capRes.status, 200);
    const { eventId, event } = await capRes.json();
    // 1 initial pass + 3 revision cycles = 4 Workhorse & 4 Devil's Advocate calls
    assert.equal(whRuns, 4);
    assert.equal(daRuns, 4);
    assert.equal(event.currentCycle, 3);
    assert.equal(event.verification.verificationStatus, 'UNVERIFIED');
    assert.ok(event.unresolvedIssues.some((i) => i.issueId === 'CRIT-PERSIST'));

    // Concurrent revision guard -> second request while first is held returns 409
    holdSecondRevision = true;
    const rev1Promise = srv2.authFetch(`${srv2.baseUrl}/events/${eventId}/revise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instructions: 'Increase total budget to 150000',
        updatedInput: { totalBudget: 150000 }
      })
    });
    // Wait until Workhorse hold promise is registered
    while (!releaseHold) {
      await new Promise((r) => setTimeout(r, 15));
    }
    const rev2Res = await srv2.authFetch(`${srv2.baseUrl}/events/${eventId}/revise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instructions: 'Conflicting revision' })
    });
    assert.equal(rev2Res.status, 409);
    const rev2Body = await rev2Res.json();
    assert.ok(['REVISION_IN_PROGRESS', 'PIPELINE_ALREADY_RUNNING'].includes(rev2Body.code));

    holdSecondRevision = false;
    releaseHold();
    const rev1Res = await rev1Promise;
    assert.equal(rev1Res.status, 202);

    let revisedEvent = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const pollRes = await srv2.authFetch(`${srv2.baseUrl}/events/${eventId}`);
      const pollBody = await pollRes.json();
      if (pollBody.event.pipelineStatus !== 'running') {
        revisedEvent = pollBody.event;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(revisedEvent);
    assert.equal(revisedEvent.input.totalBudget, 150000);
    assert.equal(revisedEvent.verification.budgetAnalysis.totalBudget, 150000);
  } finally {
    await srv2.close();
  }
});
