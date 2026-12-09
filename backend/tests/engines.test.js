import test from 'node:test';
import assert from 'node:assert/strict';
import { eventInputSchema, normalizeEventInput } from '../src/schemas/eventInputSchema.js';
import {
  buildScheduleOptions,
  validateScheduleDeterministically,
  FEASIBILITY
} from '../src/engines/schedulingEngine.js';
import { analyzeBudget } from '../src/engines/budgetEngine.js';
import { runFinalVerification, VERIFICATION_STATUS } from '../src/engines/validationEngine.js';
import { computeConsecutiveDates, areDatesConsecutive } from '../src/engines/timeUtils.js';

function makeBaseInput(overrides = {}) {
  const parsed = eventInputSchema.parse({
    eventName: 'Annual Engineering Summit',
    eventType: 'Conference',
    startDate: '2026-12-09',
    guestCount: 200,
    totalBudget: 200000,
    currency: 'INR',
    durationDays: 1,
    schedulingMode: 'USER_DEFINED',
    preferredStartTime: '09:00',
    preferredEndTime: '17:00',
    preferredTimingsFlexible: false,
    earliestPermittedStart: '08:00',
    latestPermittedFinish: '18:00',
    requireLunchBreak: true,
    lunchBreakMinutes: 45,
    requireRefreshmentBreaks: true,
    refreshmentBreakMinutes: 15,
    setupTimeMinutes: 30,
    cleanupTimeMinutes: 30,
    minTransitionMinutes: 10,
    ...overrides
  });
  return normalizeEventInput(parsed);
}

test('computeConsecutiveDates generates strictly consecutive dates for 1, 2, and custom days', () => {
  assert.deepEqual(computeConsecutiveDates('2026-12-09', 1), ['2026-12-09']);
  assert.deepEqual(computeConsecutiveDates('2026-12-09', 2), ['2026-12-09', '2026-12-10']);
  assert.deepEqual(computeConsecutiveDates('2026-12-30', 4), [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02'
  ]);
  assert.equal(areDatesConsecutive(['2026-12-09', '2026-12-11']), false);
});

test('Scheduling engine detects INFEASIBLE tight window and offers smoother Option B without replacing Option A', () => {
  const input = makeBaseInput({
    durationDays: 1,
    preferredStartTime: '10:00',
    preferredEndTime: '13:00',
    preferredTimingsFlexible: false,
    earliestPermittedStart: '10:00',
    latestPermittedFinish: '13:00'
  });

  const mastermind = {
    activities: [
      { id: 'a1', name: 'Registration', dayPreference: 1, estimatedDurationMinutes: 60, priority: 'High' },
      { id: 'a2', name: 'Keynote Speech', dayPreference: 1, estimatedDurationMinutes: 90, priority: 'Critical' },
      { id: 'a3', name: 'Panel Discussion', dayPreference: 1, estimatedDurationMinutes: 90, priority: 'High' },
      { id: 'a4', name: 'Hands-on Lab', dayPreference: 1, estimatedDurationMinutes: 120, priority: 'Medium' }
    ]
  };

  const options = buildScheduleOptions(input, mastermind);
  assert.equal(options.optionA.durationDays, 1);
  assert.equal(options.optionA.feasibilityStatus, FEASIBILITY.INFEASIBLE);
  assert.ok(options.optionA.additionalTimeRequiredMinutes > 0);
  assert.ok(options.optionA.bottleneckActivities.length > 0);
  // Option B offers multi-day feasible alternative while preserving Option A
  assert.ok(options.optionB.durationDays >= 2);
  assert.notEqual(options.optionB.feasibilityStatus, FEASIBILITY.INFEASIBLE);

  // When hard limits allow wider daily hours while preferred timings are tight, Option B achieves SMOOTH
  const widerHardInput = makeBaseInput({
    durationDays: 1,
    preferredStartTime: '10:00',
    preferredEndTime: '13:00',
    preferredTimingsFlexible: false,
    earliestPermittedStart: '08:00',
    latestPermittedFinish: '19:00'
  });
  const widerOptions = buildScheduleOptions(widerHardInput, mastermind);
  assert.equal(widerOptions.optionA.feasibilityStatus, FEASIBILITY.INFEASIBLE);
  assert.equal(widerOptions.optionB.feasibilityStatus, FEASIBILITY.SMOOTH);
});

test('Deterministic schedule validator catches overlaps, hard window violations, and shared resource conflicts', () => {
  const input = makeBaseInput({
    allowParallelSessions: false,
    fixedActivities: [
      { name: 'Keynote', dayNumber: 1, startTime: '10:00', durationMinutes: 60 }
    ],
    sequentialRules: [
      { beforeActivity: 'Registration', afterActivity: 'Keynote' }
    ]
  });

  const badSchedule = [
    {
      dayNumber: 1,
      date: '2026-12-09',
      items: [
        {
          id: '1',
          name: 'Keynote',
          type: 'activity',
          startTime: '10:00',
          endTime: '11:00',
          durationMinutes: 60,
          requiredResources: ['Hall A']
        },
        {
          id: '2',
          name: 'Registration',
          type: 'activity',
          startTime: '10:30',
          endTime: '11:30',
          durationMinutes: 60,
          requiredResources: ['Lobby']
        },
        {
          id: '3',
          name: 'Late Dinner',
          type: 'activity',
          startTime: '17:30',
          endTime: '19:00',
          durationMinutes: 90,
          requiredResources: ['Dining']
        }
      ]
    }
  ];

  const check = validateScheduleDeterministically(input, badSchedule);
  assert.equal(check.passed, false);
  assert.equal(check.feasibilityStatus, FEASIBILITY.INFEASIBLE);
  assert.ok(check.errors.some((e) => e.includes('overlap')));
  assert.ok(check.errors.some((e) => e.includes('hard restriction')));
  assert.ok(check.errors.some((e) => e.includes('Sequential rule violated')));
});

test('Budget engine detects overspending and tight per-guest budgets programmatically', () => {
  const smallBudgetInput = makeBaseInput({
    guestCount: 500,
    totalBudget: 25000,
    currency: 'INR'
  });

  const overspent = analyzeBudget(smallBudgetInput, [
    { category: 'Venue', allocatedAmount: 15000, rationale: 'Hall' },
    { category: 'Food and beverages', allocatedAmount: 15000, rationale: 'Catering' }
  ]);

  assert.equal(overspent.isOverspent, true);
  assert.equal(overspent.overspentAmount, 5000);
  assert.equal(overspent.validation.passed, false);
  assert.ok(overspent.validation.warnings.some((w) => w.includes('Emergency reserve')));
  assert.ok(overspent.validation.warnings.some((w) => w.includes('per guest')));
});

test('Final verification refuses VERIFIED when Critical AI issue remains even if deterministic math passes', () => {
  const input = makeBaseInput();
  const validSchedule = [
    {
      dayNumber: 1,
      date: '2026-12-09',
      items: [
        {
          id: 's1',
          name: 'Setup',
          type: 'setup',
          startTime: '08:30',
          endTime: '09:00',
          durationMinutes: 30,
          requiredResources: ['Main Hall']
        },
        {
          id: 'a1',
          name: 'Opening Session',
          type: 'activity',
          startTime: '09:00',
          endTime: '12:00',
          durationMinutes: 180,
          requiredResources: ['Main Hall']
        },
        {
          id: 'b1',
          name: 'Lunch Break',
          type: 'break',
          startTime: '12:00',
          endTime: '12:45',
          durationMinutes: 45,
          requiredResources: ['Dining']
        },
        {
          id: 'c1',
          name: 'Cleanup',
          type: 'cleanup',
          startTime: '16:30',
          endTime: '17:00',
          durationMinutes: 30,
          requiredResources: ['Main Hall']
        }
      ]
    }
  ];

  const verificationWithCritical = runFinalVerification({
    normalizedInput: input,
    activeSchedule: validSchedule,
    activeDurationDays: 1,
    rawBudgetAllocation: [
      { category: 'Venue', allocatedAmount: 80000 },
      { category: 'Food and beverages', allocatedAmount: 90000 },
      { category: 'Emergency reserve', allocatedAmount: 20000 }
    ],
    devilsAdvocateOutput: {
      overallAssessment: 'CRITICAL_CONCERNS',
      issues: [
        {
          issueId: 'DA-1',
          issueDescription: 'Missing fire safety marshals for 200 guests',
          severity: 'Critical',
          affectedTask: 'Safety',
          reason: 'Compliance gap',
          suggestedCorrection: 'Assign 2 safety marshals',
          mandatoryRevision: true
        }
      ]
    }
  });

  assert.equal(verificationWithCritical.verificationStatus, VERIFICATION_STATUS.UNVERIFIED);

  const verificationClean = runFinalVerification({
    normalizedInput: input,
    activeSchedule: validSchedule,
    activeDurationDays: 1,
    rawBudgetAllocation: [
      { category: 'Venue', allocatedAmount: 80000 },
      { category: 'Food and beverages', allocatedAmount: 90000 },
      { category: 'Emergency reserve', allocatedAmount: 20000 }
    ],
    devilsAdvocateOutput: {
      overallAssessment: 'APPROVED',
      issues: []
    }
  });

  assert.equal(verificationClean.verificationStatus, VERIFICATION_STATUS.VERIFIED);
});

test('Budget engine normalizes aliases and flags missing meal coverage or tight reserves', () => {
  const input = makeBaseInput({
    eventType: 'Conference',
    guestCount: 100,
    totalBudget: 100000,
    currency: 'INR'
  });

  const normalized = analyzeBudget(input, [
    { category: 'Catering', allocatedAmount: 5000, rationale: 'Tea/Coffee only' },
    { category: 'Decor', allocatedAmount: 45000, rationale: 'Stage branding' },
    { category: 'Contingency', allocatedAmount: 2000, rationale: 'Small buffer' },
    { category: 'Venue Rental', allocatedAmount: 40000, rationale: 'Main hall' }
  ]);

  assert.equal(normalized.totalAllocated, 92000);
  assert.equal(normalized.remainingBalance, 8000);
  assert.equal(normalized.isOverspent, false);

  const foodCat = normalized.categories.find((c) => c.category === 'Food and beverages');
  const reserveCat = normalized.categories.find((c) => c.category === 'Emergency reserve');
  assert.equal(foodCat.allocatedAmount, 5000);
  assert.equal(reserveCat.allocatedAmount, 2000);

  // < 5% reserve (2000 < 5000) and < 150 INR food per guest (5000 / 100 = 50) trigger warnings
  assert.ok(normalized.validation.warnings.some((w) => w.includes('Emergency reserve')));
  assert.ok(normalized.validation.warnings.some((w) => w.includes('Food and beverages allocation')));
});

test('Scheduling engine handles fixed activities outside hard window, dependency cycles, and parallel resource checks', () => {
  const infeasibleInput = makeBaseInput({
    earliestPermittedStart: '09:00',
    latestPermittedFinish: '17:00',
    fixedActivities: [
      { id: 'fix-late', name: 'After-Hours Gala', dayNumber: 1, startTime: '17:30', durationMinutes: 60 }
    ]
  });

  const optOut = buildScheduleOptions(infeasibleInput, { activities: [] });
  assert.equal(optOut.optionA.feasibilityStatus, FEASIBILITY.INFEASIBLE);
  const fixedCheck = validateScheduleDeterministically(infeasibleInput, optOut.optionA.dayWiseSchedule);
  assert.equal(fixedCheck.passed, false);
  assert.ok(fixedCheck.errors.some((e) => e.includes('violates hard restriction')));

  // Dependency cycle does not hang or drop activities
  const cycleInput = makeBaseInput({ setupTimeMinutes: 15, cleanupTimeMinutes: 15, minTransitionMinutes: 5 });
  const cycleRes = buildScheduleOptions(cycleInput, {
    activities: [
      { id: 'A', name: 'Session A', estimatedDurationMinutes: 45, dependencies: ['B'], priority: 'High' },
      { id: 'B', name: 'Session B', estimatedDurationMinutes: 45, dependencies: ['A'], priority: 'Medium' }
    ]
  });
  assert.equal(cycleRes.optionA.feasibilityStatus !== undefined, true);
  const scheduledActivities = cycleRes.optionA.dayWiseSchedule[0].items.filter((i) => i.type === 'activity');
  assert.equal(scheduledActivities.length, 2);

  // Parallel sessions: shared resource is flagged vs distinct resources are permitted
  const parallelInput = makeBaseInput({ allowParallelSessions: true });
  const sharedResConflict = validateScheduleDeterministically(parallelInput, [
    {
      dayNumber: 1,
      date: '2026-12-09',
      items: [
        { id: 'p1', name: 'Track 1', type: 'activity', startTime: '10:00', endTime: '11:00', durationMinutes: 60, requiredResources: ['Main Hall'] },
        { id: 'p2', name: 'Track 2', type: 'activity', startTime: '10:00', endTime: '11:00', durationMinutes: 60, requiredResources: ['Main Hall'] }
      ]
    }
  ]);
  assert.equal(sharedResConflict.passed, false);
  assert.ok(sharedResConflict.errors.some((e) => e.includes('resource conflict')));

  const distinctResOk = validateScheduleDeterministically(parallelInput, [
    {
      dayNumber: 1,
      date: '2026-12-09',
      items: [
        { id: 'p1', name: 'Track 1', type: 'activity', startTime: '10:00', endTime: '11:00', durationMinutes: 60, requiredResources: ['Hall A'] },
        { id: 'p2', name: 'Track 2', type: 'activity', startTime: '10:00', endTime: '11:00', durationMinutes: 60, requiredResources: ['Hall B'] }
      ]
    }
  ]);
  assert.equal(distinctResOk.errors.some((e) => e.includes('resource conflict')), false);
});
