import {
  areDatesConsecutive,
  computeConsecutiveDates,
  formatMinutesHuman,
  minutesToTime,
  parseTimeToMinutes,
  roundUpToNearest
} from './timeUtils.js';

export const FEASIBILITY = {
  SMOOTH: 'FEASIBLE AND SMOOTH',
  TIGHT: 'FEASIBLE BUT TIGHT',
  INFEASIBLE: 'INFEASIBLE'
};

/**
 * Topologically orders activities respecting Mastermind dependencies and user sequentialRules.
 * Falls back gracefully while flagging dependency cycles.
 */
function topologicalOrderActivities(activities, sequentialRules = []) {
  const byId = new Map();
  const byName = new Map();
  activities.forEach((act) => {
    byId.set(act.id, act);
    byName.set(act.name.trim().toLowerCase(), act);
  });

  const adj = new Map();
  const inDegree = new Map();
  activities.forEach((act) => {
    adj.set(act.id, new Set());
    inDegree.set(act.id, 0);
  });

  const addEdge = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    if (!adj.get(fromId).has(toId)) {
      adj.get(fromId).add(toId);
      inDegree.set(toId, (inDegree.get(toId) || 0) + 1);
    }
  };

  for (const act of activities) {
    for (const dep of act.dependencies || []) {
      const depAct = byId.get(dep) || byName.get(String(dep).trim().toLowerCase());
      if (depAct) addEdge(depAct.id, act.id);
    }
  }

  for (const rule of sequentialRules || []) {
    const beforeAct = byName.get(String(rule.beforeActivity).trim().toLowerCase());
    const afterAct = byName.get(String(rule.afterActivity).trim().toLowerCase());
    if (beforeAct && afterAct) addEdge(beforeAct.id, afterAct.id);
  }

  const priorityRank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const queue = activities
    .filter((a) => (inDegree.get(a.id) || 0) === 0)
    .sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2));

  const ordered = [];
  while (queue.length > 0) {
    const current = queue.shift();
    ordered.push(current);
    for (const nextId of adj.get(current.id) || []) {
      inDegree.set(nextId, inDegree.get(nextId) - 1);
      if (inDegree.get(nextId) === 0) {
        queue.push(byId.get(nextId));
        queue.sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2));
      }
    }
  }

  const hasCycle = ordered.length < activities.length;
  if (hasCycle) {
    const seen = new Set(ordered.map((a) => a.id));
    for (const act of activities) {
      if (!seen.has(act.id)) ordered.push(act);
    }
  }

  return { ordered, hasCycle, adj };
}

function normalizeKnownDuration(activity, knownDurations = []) {
  const match = knownDurations.find(
    (k) => k.activityName.trim().toLowerCase() === activity.name.trim().toLowerCase()
  );
  if (match) {
    return { durationMinutes: match.durationMinutes, isEstimatedDuration: false };
  }
  return {
    durationMinutes: activity.estimatedDurationMinutes || 45,
    isEstimatedDuration: activity.isEstimatedDuration ?? true
  };
}

function buildDayWindow(input, dayNumber, date, mode) {
  const override = (input.normalizedDayWindows || []).find((d) => d.dayNumber === dayNumber);
  const hardStart = parseTimeToMinutes(
    override?.earliestPermittedStart || input.earliestPermittedStart || '07:00'
  );
  const hardEnd = parseTimeToMinutes(
    override?.latestPermittedFinish || input.latestPermittedFinish || '22:00'
  );

  if (mode === 'USER_WINDOW') {
    const prefStart = parseTimeToMinutes(override?.preferredStartTime || input.preferredStartTime);
    const prefEnd = parseTimeToMinutes(override?.preferredEndTime || input.preferredEndTime);
    return {
      dayNumber,
      date,
      hardStart,
      hardEnd,
      windowStart: prefStart !== null ? Math.max(hardStart, prefStart) : hardStart,
      windowEnd: prefEnd !== null ? Math.min(hardEnd, prefEnd) : hardEnd,
      preferredStart: prefStart,
      preferredEnd: prefEnd,
      isFlexible: override?.preferredTimingsFlexible ?? input.preferredTimingsFlexible ?? true
    };
  }

  // TRIO_OPTIMIZED uses full permitted hard bounds (preferring reasonable 09:00 start if allowed)
  const comfortableStart = Math.max(hardStart, Math.min(hardEnd - 120, parseTimeToMinutes('09:00')));
  return {
    dayNumber,
    date,
    hardStart,
    hardEnd,
    windowStart: input.schedulingMode === 'TRIO_OPTIMIZED' ? comfortableStart : hardStart,
    windowEnd: hardEnd,
    preferredStart: override?.preferredStartTime
      ? parseTimeToMinutes(override.preferredStartTime)
      : null,
    preferredEnd: override?.preferredEndTime ? parseTimeToMinutes(override.preferredEndTime) : null,
    isFlexible: true
  };
}

/**
 * Deterministic single-option schedule builder.
 * Places fixed activities first, inserts setup/cleanup/breaks/transitions, and packs flexible activities.
 */
function constructOptionSchedule(input, mastermindActivities, durationDays, windowMode, label) {
  const eventDates = computeConsecutiveDates(input.startDate, durationDays);
  const { ordered, hasCycle } = topologicalOrderActivities(
    mastermindActivities,
    input.sequentialRules
  );

  const setupMins = input.setupTimeMinutes ?? 30;
  const cleanupMins = input.cleanupTimeMinutes ?? 30;
  const transitionMins = input.minTransitionMinutes ?? 10;

  const dayPlans = eventDates.map((date, idx) => {
    const win = buildDayWindow(input, idx + 1, date, windowMode);
    return {
      ...win,
      items: [],
      unscheduled: []
    };
  });

  const issues = [];
  if (hasCycle) {
    issues.push('Circular dependency detected among activities; order approximated.');
  }

  // 1. Place fixed-time activities from user input first
  const fixedNames = new Set();
  for (const fa of input.fixedActivities || []) {
    const targetDayIdx = Math.min(Math.max(1, fa.dayNumber), durationDays) - 1;
    const day = dayPlans[targetDayIdx];
    const startMin = parseTimeToMinutes(fa.startTime);
    const endMin = startMin + fa.durationMinutes;
    fixedNames.add(fa.name.trim().toLowerCase());

    if (startMin < day.hardStart || endMin > day.hardEnd) {
      issues.push(
        `Fixed activity "${fa.name}" (${fa.startTime}-${minutesToTime(endMin)}) violates Day ${day.dayNumber} hard limits (${minutesToTime(day.hardStart)}-${minutesToTime(day.hardEnd)}).`
      );
    }

    day.items.push({
      id: fa.id || `fixed-${day.dayNumber}-${day.items.length + 1}`,
      activityId: null,
      name: fa.name,
      type: 'activity',
      isFixed: true,
      startMin,
      endMin,
      startTime: minutesToTime(startMin),
      endTime: minutesToTime(endMin),
      durationMinutes: fa.durationMinutes,
      responsibility: 'Fixed Session Lead',
      requiredResources: fa.requiredResources || [],
      notes: fa.notes || 'User-specified fixed-time activity',
      isEstimated: false
    });
  }

  // 2. Determine required breaks per day
  const addDayBreaks = (day) => {
    const span = day.windowEnd - day.windowStart;
    if (input.requireLunchBreak && span >= 240 && day.windowStart <= 13 * 60 + 30 && day.windowEnd >= 12 * 60) {
      const lunchStart = Math.max(day.windowStart + 90, Math.min(13 * 60, day.windowEnd - input.lunchBreakMinutes - 60));
      if (lunchStart + input.lunchBreakMinutes <= day.hardEnd) {
        day.items.push({
          id: `break-lunch-d${day.dayNumber}`,
          activityId: null,
          name: 'Lunch Break',
          type: 'break',
          isFixed: false,
          startMin: lunchStart,
          endMin: lunchStart + input.lunchBreakMinutes,
          startTime: minutesToTime(lunchStart),
          endTime: minutesToTime(lunchStart + input.lunchBreakMinutes),
          durationMinutes: input.lunchBreakMinutes,
          responsibility: 'Catering & Hospitality Team',
          requiredResources: ['Dining / Catering Area'],
          notes: 'Required lunch break',
          isEstimated: false
        });
      }
    }
    if (input.requireDinnerBreak && day.windowEnd >= 19 * 60 + 30) {
      const dinnerStart = Math.max(day.windowStart + 120, Math.min(20 * 60, day.windowEnd - input.dinnerBreakMinutes - 30));
      if (dinnerStart + input.dinnerBreakMinutes <= day.hardEnd) {
        day.items.push({
          id: `break-dinner-d${day.dayNumber}`,
          activityId: null,
          name: 'Dinner Break',
          type: 'break',
          isFixed: false,
          startMin: dinnerStart,
          endMin: dinnerStart + input.dinnerBreakMinutes,
          startTime: minutesToTime(dinnerStart),
          endTime: minutesToTime(dinnerStart + input.dinnerBreakMinutes),
          durationMinutes: input.dinnerBreakMinutes,
          responsibility: 'Catering & Hospitality Team',
          requiredResources: ['Dining / Catering Area'],
          notes: 'Required dinner break',
          isEstimated: false
        });
      }
    }
    if (input.requireRefreshmentBreaks && span >= 240) {
      const refStart = Math.min(
        Math.max(day.windowStart + 90, 10 * 60 + 45),
        day.windowEnd - input.refreshmentBreakMinutes - 30
      );
      const overlapsExisting = day.items.some(
        (it) => refStart < it.endMin && refStart + input.refreshmentBreakMinutes > it.startMin
      );
      if (!overlapsExisting && refStart >= day.hardStart && refStart + input.refreshmentBreakMinutes <= day.hardEnd) {
        day.items.push({
          id: `break-refresh-d${day.dayNumber}`,
          activityId: null,
          name: 'Refreshment & Networking Break',
          type: 'break',
          isFixed: false,
          startMin: refStart,
          endMin: refStart + input.refreshmentBreakMinutes,
          startTime: minutesToTime(refStart),
          endTime: minutesToTime(refStart + input.refreshmentBreakMinutes),
          durationMinutes: input.refreshmentBreakMinutes,
          responsibility: 'Hospitality Team',
          requiredResources: ['Refreshment Counter'],
          notes: 'Short refreshment break',
          isEstimated: false
        });
      }
    }
  };

  dayPlans.forEach(addDayBreaks);

  // 3. Reserve setup and cleanup slots on each day
  dayPlans.forEach((day) => {
    const effectiveStart =
      windowMode === 'TRIO_OPTIMIZED'
        ? Math.max(day.hardStart, day.windowStart - setupMins)
        : day.windowStart;
    if (setupMins > 0) {
      day.items.push({
        id: `setup-d${day.dayNumber}`,
        activityId: null,
        name: 'Venue Setup & Readiness Check',
        type: 'setup',
        isFixed: false,
        startMin: effectiveStart,
        endMin: effectiveStart + setupMins,
        startTime: minutesToTime(effectiveStart),
        endTime: minutesToTime(effectiveStart + setupMins),
        durationMinutes: setupMins,
        responsibility: 'Operations & Logistics Lead',
        requiredResources: ['Main Venue'],
        notes: 'Pre-event setup buffer',
        isEstimated: false
      });
    }
  });

  // 4. Filter out activities already covered as fixedActivities
  const flexibleActivities = ordered.filter(
    (act) => !fixedNames.has(act.name.trim().toLowerCase()) && !act.isFixed
  );

  // Distribute activities across days respecting dayPreference (clamped to durationDays)
  const findNextSlot = (day, duration, minStartMin, allowOverflowIntoHard) => {
    const limitEnd = (allowOverflowIntoHard ? day.hardEnd : day.windowEnd) - cleanupMins;
    const sorted = [...day.items].sort((a, b) => a.startMin - b.startMin);
    let cursor = Math.max(day.windowStart, minStartMin);

    for (const item of sorted) {
      const bufferBefore = item.type === 'activity' ? transitionMins : 0;
      if (cursor + duration + bufferBefore <= item.startMin) {
        if (cursor + duration <= limitEnd) {
          return cursor;
        }
      }
      const nextCursor = item.endMin + (item.type === 'activity' ? transitionMins : 0);
      if (nextCursor > cursor) cursor = nextCursor;
    }

    if (cursor + duration <= limitEnd) {
      return cursor;
    }
    return null;
  };

  let overflowMinutesTotal = 0;
  const bottleneckActivities = [];
  const activityEndTimeById = new Map();
  const isExpandedMultiDay = durationDays > (input.durationDays || 1);
  const totalFlexibleMinutes = flexibleActivities.reduce(
    (sum, act) => sum + normalizeKnownDuration(act, input.knownActivityDurations).durationMinutes,
    0
  );
  const targetDailyActivityMinutes =
    durationDays > 0 ? Math.ceil(totalFlexibleMinutes / durationDays) : totalFlexibleMinutes;

  const getDayActivityMinutes = (day) =>
    day.items
      .filter((i) => i.type === 'activity')
      .reduce((sum, i) => sum + i.durationMinutes, 0);

  for (const act of flexibleActivities) {
    const { durationMinutes, isEstimatedDuration } = normalizeKnownDuration(
      act,
      input.knownActivityDurations
    );

    // Dependency earliest constraint (day & time)
    let minDayIdx = 0;
    let minStartAfterDeps = 0;
    for (const dep of act.dependencies || []) {
      const depPlacement = activityEndTimeById.get(dep);
      if (depPlacement) {
        if (depPlacement.dayIdx > minDayIdx) {
          minDayIdx = depPlacement.dayIdx;
          minStartAfterDeps = depPlacement.endMin + transitionMins;
        } else if (depPlacement.dayIdx === minDayIdx) {
          minStartAfterDeps = Math.max(minStartAfterDeps, depPlacement.endMin + transitionMins);
        }
      }
    }

    const preferredDayIdx = Math.min(
      Math.max(minDayIdx, (act.dayPreference || 1) - 1),
      durationDays - 1
    );

    // When expanding to extra days, balance load evenly across days >= minDayIdx
    let candidateDayOrder = [];
    if (isExpandedMultiDay) {
      const validDays = [];
      for (let d = minDayIdx; d < durationDays; d++) validDays.push(d);
      const underTarget = validDays.filter(
        (d) => getDayActivityMinutes(dayPlans[d]) < targetDailyActivityMinutes
      );
      const rest = validDays.filter((d) => !underTarget.includes(d));
      underTarget.sort(
        (a, b) => getDayActivityMinutes(dayPlans[a]) - getDayActivityMinutes(dayPlans[b])
      );
      rest.sort(
        (a, b) => getDayActivityMinutes(dayPlans[a]) - getDayActivityMinutes(dayPlans[b])
      );
      candidateDayOrder = [...underTarget, ...rest];
    } else {
      for (let d = preferredDayIdx; d < durationDays; d++) candidateDayOrder.push(d);
      for (let d = minDayIdx; d < preferredDayIdx; d++) candidateDayOrder.push(d);
    }

    let placed = false;
    for (const dayIdx of candidateDayOrder) {
      const day = dayPlans[dayIdx];
      const minStart = dayIdx === minDayIdx ? minStartAfterDeps : day.windowStart;
      let slot = findNextSlot(day, durationMinutes, minStart, false);
      let usedHardExtension = false;

      if (slot === null && windowMode === 'USER_WINDOW' && day.isFlexible && day.windowEnd < day.hardEnd) {
        slot = findNextSlot(day, durationMinutes, minStart, true);
        usedHardExtension = slot !== null;
      }

      if (slot !== null) {
        const endMin = slot + durationMinutes;
        day.items.push({
          id: `act-${act.id}`,
          activityId: act.id,
          name: act.name,
          type: 'activity',
          isFixed: false,
          startMin: slot,
          endMin,
          startTime: minutesToTime(slot),
          endTime: minutesToTime(endMin),
          durationMinutes,
          responsibility: act.suggestedResponsibility || 'Event Coordinator',
          requiredResources: act.requiredResources || [],
          notes: usedHardExtension
            ? `${act.notes || ''} [Extended into flexible hard window]`.trim()
            : act.notes || '',
          isEstimated: isEstimatedDuration
        });
        activityEndTimeById.set(act.id, { dayIdx, endMin });
        if (usedHardExtension) {
          issues.push(
            `Activity "${act.name}" required extending past preferred finish time into flexible permitted hours on Day ${day.dayNumber}.`
          );
        }
        placed = true;
        break;
      }
    }

    if (!placed) {
      overflowMinutesTotal += durationMinutes + transitionMins;
      bottleneckActivities.push(act.name);
      dayPlans[preferredDayIdx].unscheduled.push({
        name: act.name,
        durationMinutes,
        reason: 'Insufficient time within daily permitted window'
      });
    }
  }

  // 5. Place cleanup at the end of each day's scheduled items (within hardEnd)
  dayPlans.forEach((day) => {
    day.items.sort((a, b) => a.startMin - b.startMin);
    const lastEnd = day.items.length > 0 ? Math.max(...day.items.map((i) => i.endMin)) : day.windowStart;
    if (cleanupMins > 0) {
      const cleanupStart = lastEnd;
      const cleanupEnd = cleanupStart + cleanupMins;
      if (cleanupEnd > day.hardEnd) {
        overflowMinutesTotal += cleanupEnd - day.hardEnd;
        issues.push(
          `Day ${day.dayNumber} cleanup finishes at ${minutesToTime(cleanupEnd)}, exceeding hard limit ${minutesToTime(day.hardEnd)}.`
        );
      }
      day.items.push({
        id: `cleanup-d${day.dayNumber}`,
        activityId: null,
        name: 'Venue Teardown & Cleanup',
        type: 'cleanup',
        isFixed: false,
        startMin: cleanupStart,
        endMin: cleanupEnd,
        startTime: minutesToTime(cleanupStart),
        endTime: minutesToTime(cleanupEnd),
        durationMinutes: cleanupMins,
        responsibility: 'Operations & Cleanup Crew',
        requiredResources: ['Main Venue'],
        notes: 'Post-event teardown buffer',
        isEstimated: false
      });
    }
    day.items.sort((a, b) => a.startMin - b.startMin);
  });

  // 6. Compute feasibility and metrics
  const dailySummary = dayPlans.map((day) => {
    const actItems = day.items.filter((i) => i.type === 'activity');
    const breakItems = day.items.filter((i) => i.type === 'break');
    const totalActivityMins = actItems.reduce((s, i) => s + i.durationMinutes, 0);
    const totalBreakMins = breakItems.reduce((s, i) => s + i.durationMinutes, 0);
    const firstStart = day.items.length ? Math.min(...day.items.map((i) => i.startMin)) : day.windowStart;
    const lastEnd = day.items.length ? Math.max(...day.items.map((i) => i.endMin)) : day.windowEnd;
    const hardSpan = Math.max(1, day.hardEnd - day.hardStart);
    const windowSpan = Math.max(1, day.windowEnd - day.windowStart);
    const scheduledSpan = Math.max(0, lastEnd - firstStart);
    const utilizationPct = Math.round((scheduledSpan / windowSpan) * 100);

    return {
      dayNumber: day.dayNumber,
      date: day.date,
      startTime: minutesToTime(firstStart),
      finishTime: minutesToTime(lastEnd),
      hardStart: minutesToTime(day.hardStart),
      hardEnd: minutesToTime(day.hardEnd),
      activityCount: actItems.length,
      breakCount: breakItems.length,
      totalActivityMinutes: totalActivityMins,
      totalBreakMinutes: totalBreakMins,
      utilizationPct,
      hardUtilizationPct: Math.round((scheduledSpan / hardSpan) * 100),
      unscheduledCount: day.unscheduled.length
    };
  });

  const maxUtilization = Math.max(...dailySummary.map((d) => d.utilizationPct));
  const hasHardViolation =
    bottleneckActivities.length > 0 ||
    overflowMinutesTotal > 0 ||
    issues.some((msg) => msg.includes('violates Day') || msg.includes('exceeding hard limit'));

  let feasibilityStatus = FEASIBILITY.SMOOTH;
  const feasibilityReasons = [];

  if (hasHardViolation) {
    feasibilityStatus = FEASIBILITY.INFEASIBLE;
    if (bottleneckActivities.length > 0) {
      feasibilityReasons.push(
        `${bottleneckActivities.length} activit${bottleneckActivities.length === 1 ? 'y' : 'ies'} could not fit: ${bottleneckActivities.join(', ')}.`
      );
    }
    if (overflowMinutesTotal > 0) {
      feasibilityReasons.push(
        `Estimated ${formatMinutesHuman(roundUpToNearest(overflowMinutesTotal, 15))} of additional schedule time required.`
      );
    }
  } else if (
    maxUtilization > 88 ||
    issues.length > 0 ||
    dailySummary.some((d) => d.activityCount > 0 && d.breakCount === 0 && d.totalActivityMinutes > 240)
  ) {
    feasibilityStatus = FEASIBILITY.TIGHT;
    feasibilityReasons.push(
      `Peak daily schedule utilization is ${maxUtilization}%, leaving minimal buffer for delays.`
    );
  } else {
    feasibilityReasons.push(
      'All activities, required breaks, transitions, setup, and cleanup fit comfortably within permitted bounds.'
    );
  }

  feasibilityReasons.push(...issues);

  const dayWiseSchedule = dayPlans.map((day) => ({
    dayNumber: day.dayNumber,
    date: day.date,
    items: day.items.map(({ startMin, endMin, isFixed, ...rest }) => rest)
  }));

  return {
    optionId: label === 'USER_REQUESTED' ? 'OPTION_A' : 'OPTION_B',
    label:
      label === 'USER_REQUESTED'
        ? "Option A — User's Requested Schedule"
        : "Option B — TRIO's Recommended Schedule",
    durationDays,
    eventDates,
    feasibilityStatus,
    feasibilityReasons,
    additionalTimeRequiredMinutes: hasHardViolation ? roundUpToNearest(overflowMinutesTotal, 15) : 0,
    bottleneckActivities,
    dailySummary,
    dayWiseSchedule
  };
}

/**
 * Generates Option A (User's Requested Schedule) and Option B (TRIO's Recommended Schedule).
 */
export function buildScheduleOptions(normalizedInput, mastermindOutput) {
  const activities = mastermindOutput?.activities || [];

  // Option A strictly respects user's requested duration & preferred timing mode
  const optionAWindowMode =
    normalizedInput.schedulingMode === 'USER_DEFINED' ? 'USER_WINDOW' : 'TRIO_OPTIMIZED';
  const optionA = constructOptionSchedule(
    normalizedInput,
    activities,
    normalizedInput.durationDays,
    optionAWindowMode,
    'USER_REQUESTED'
  );

  // Option B explores smoother single-duration optimization OR +1 day recommendation if tight/infeasible
  let optionB = constructOptionSchedule(
    normalizedInput,
    activities,
    normalizedInput.durationDays,
    'TRIO_OPTIMIZED',
    'TRIO_RECOMMENDED'
  );

  const shouldRecommendExtraDay =
    optionB.feasibilityStatus === FEASIBILITY.INFEASIBLE ||
    (normalizedInput.durationDays === 1 &&
      (optionA.feasibilityStatus !== FEASIBILITY.SMOOTH ||
        (optionB.dailySummary[0]?.utilizationPct ?? 0) > 82));

  if (shouldRecommendExtraDay && normalizedInput.durationDays < 14) {
    let bestCandidate = null;
    const maxExtra = Math.min(3, 14 - normalizedInput.durationDays);

    for (let extra = 1; extra <= maxExtra; extra++) {
      const candidate = constructOptionSchedule(
        normalizedInput,
        activities,
        normalizedInput.durationDays + extra,
        'TRIO_OPTIMIZED',
        'TRIO_RECOMMENDED'
      );

      if (candidate.feasibilityStatus === FEASIBILITY.SMOOTH) {
        bestCandidate = candidate;
        break;
      }
      if (
        !bestCandidate ||
        (bestCandidate.feasibilityStatus === FEASIBILITY.INFEASIBLE &&
          candidate.feasibilityStatus !== FEASIBILITY.INFEASIBLE) ||
        candidate.additionalTimeRequiredMinutes < bestCandidate.additionalTimeRequiredMinutes
      ) {
        bestCandidate = candidate;
      }
    }

    if (
      bestCandidate &&
      (bestCandidate.feasibilityStatus !== FEASIBILITY.INFEASIBLE ||
        (optionB.feasibilityStatus === FEASIBILITY.INFEASIBLE &&
          bestCandidate.additionalTimeRequiredMinutes < optionB.additionalTimeRequiredMinutes))
    ) {
      bestCandidate.feasibilityReasons.unshift(
        `Expanding from ${normalizedInput.durationDays} day(s) to ${bestCandidate.durationDays} consecutive days ${
          bestCandidate.feasibilityStatus === FEASIBILITY.INFEASIBLE
            ? 'reduces scheduling overflow'
            : 'eliminates bottlenecks and improves break spacing'
        }.`
      );
      optionB = bestCandidate;
    }
  }

  return {
    optionA,
    optionB,
    hasMeaningfulAlternative:
      optionA.durationDays !== optionB.durationDays ||
      optionA.feasibilityStatus !== optionB.feasibilityStatus ||
      JSON.stringify(optionA.dailySummary) !== JSON.stringify(optionB.dailySummary)
  };
}

/**
 * Deterministic validation of ANY dayWiseSchedule (e.g. Workhorse AI output or selected option).
 * Checks time arithmetic, hard windows, overlaps, parallel resource conflicts, breaks,
 * fixed activities, dependencies, and consecutive dates.
 */
export function validateScheduleDeterministically(normalizedInput, dayWiseSchedule, optionDurationDays = null) {
  const errors = [];
  const warnings = [];
  const expectedDuration = optionDurationDays || normalizedInput.durationDays;
  const expectedDates = computeConsecutiveDates(normalizedInput.startDate, expectedDuration);

  if (!Array.isArray(dayWiseSchedule) || dayWiseSchedule.length === 0) {
    return {
      passed: false,
      feasibilityStatus: FEASIBILITY.INFEASIBLE,
      errors: ['Schedule has no scheduled days.'],
      warnings: [],
      metrics: { totalItems: 0, totalActivityMinutes: 0, totalBreakMinutes: 0 }
    };
  }

  const actualDates = dayWiseSchedule.map((d) => d.date);
  if (!areDatesConsecutive(actualDates)) {
    errors.push(`Event dates [${actualDates.join(', ')}] are not consecutive.`);
  }
  if (actualDates.length !== expectedDates.length || actualDates[0] !== expectedDates[0]) {
    errors.push(
      `Scheduled dates [${actualDates.join(', ')}] do not match expected consecutive dates [${expectedDates.join(', ')}].`
    );
  }

  let totalItems = 0;
  let totalActivityMinutes = 0;
  let totalBreakMinutes = 0;
  const placedActivitiesByName = new Map();

  for (const day of dayWiseSchedule) {
    const win =
      (normalizedInput.normalizedDayWindows || []).find((w) => w.dayNumber === day.dayNumber) ||
      normalizedInput.normalizedDayWindows?.[0] || {
        earliestPermittedStart: normalizedInput.earliestPermittedStart,
        latestPermittedFinish: normalizedInput.latestPermittedFinish
      };

    const hardStart = parseTimeToMinutes(win.earliestPermittedStart);
    const hardEnd = parseTimeToMinutes(win.latestPermittedFinish);

    const parsedItems = [];
    for (const item of day.items || []) {
      totalItems++;
      const s = parseTimeToMinutes(item.startTime);
      const e = parseTimeToMinutes(item.endTime);

      if (s === null || e === null) {
        errors.push(`Day ${day.dayNumber} item "${item.name}" has invalid time format.`);
        continue;
      }
      if (e <= s) {
        errors.push(`Day ${day.dayNumber} item "${item.name}" finishes before or at start time.`);
        continue;
      }
      if (e - s !== item.durationMinutes) {
        warnings.push(
          `Day ${day.dayNumber} item "${item.name}" duration (${item.durationMinutes}m) differs from ${item.startTime}-${item.endTime} (${e - s}m).`
        );
      }
      if (s < hardStart || e > hardEnd) {
        errors.push(
          `Day ${day.dayNumber} "${item.name}" (${item.startTime}-${item.endTime}) violates hard restriction (${win.earliestPermittedStart}-${win.latestPermittedFinish}).`
        );
      }

      if (item.type === 'activity') totalActivityMinutes += e - s;
      if (item.type === 'break') totalBreakMinutes += e - s;

      placedActivitiesByName.set(item.name.trim().toLowerCase(), {
        dayNumber: day.dayNumber,
        startMin: s,
        endMin: e
      });

      parsedItems.push({ ...item, startMin: s, endMin: e });
    }

    parsedItems.sort((a, b) => a.startMin - b.startMin);

    // Check overlaps & parallel resource conflicts
    for (let i = 0; i < parsedItems.length; i++) {
      const a = parsedItems[i];
      let concurrentCount = 1;
      for (let j = i + 1; j < parsedItems.length; j++) {
        const b = parsedItems[j];
        if (b.startMin < a.endMin) {
          concurrentCount++;
          const bothActivities = a.type === 'activity' && b.type === 'activity';
          if (!bothActivities || !normalizedInput.allowParallelSessions) {
            errors.push(
              `Day ${day.dayNumber} overlap: "${a.name}" (${a.startTime}-${a.endTime}) overlaps with "${b.name}" (${b.startTime}-${b.endTime}).`
            );
          } else {
            const resA = new Set((a.requiredResources || []).map((r) => r.toLowerCase()));
            const shared = (b.requiredResources || []).filter((r) => resA.has(r.toLowerCase()));
            if (shared.length > 0) {
              errors.push(
                `Day ${day.dayNumber} resource conflict on [${shared.join(', ')}] between parallel sessions "${a.name}" and "${b.name}".`
              );
            }
            if (concurrentCount > (normalizedInput.availableParallelTracks || 1)) {
              errors.push(
                `Day ${day.dayNumber} has ${concurrentCount} concurrent activities, exceeding available parallel tracks (${normalizedInput.availableParallelTracks}).`
              );
            }
          }
        }
      }

      // Check transition gap between sequential non-overlapping activities
      if (i + 1 < parsedItems.length) {
        const next = parsedItems[i + 1];
        if (
          a.type === 'activity' &&
          next.type === 'activity' &&
          next.startMin >= a.endMin &&
          next.startMin - a.endMin < (normalizedInput.minTransitionMinutes ?? 0)
        ) {
          warnings.push(
            `Day ${day.dayNumber}: Only ${next.startMin - a.endMin}m gap between "${a.name}" and "${next.name}" (minimum transition: ${normalizedInput.minTransitionMinutes}m).`
          );
        }
      }
    }

    // Check required breaks on active days
    const dayActivities = parsedItems.filter((i) => i.type === 'activity');
    if (dayActivities.length > 0) {
      const span =
        Math.max(...dayActivities.map((i) => i.endMin)) -
        Math.min(...dayActivities.map((i) => i.startMin));
      const breaks = parsedItems.filter((i) => i.type === 'break');
      if (normalizedInput.requireLunchBreak && span >= 300) {
        const hasLunch = breaks.some((b) => b.endMin - b.startMin >= normalizedInput.lunchBreakMinutes);
        if (!hasLunch) {
          warnings.push(
            `Day ${day.dayNumber} spans ${formatMinutesHuman(span)} without a ${normalizedInput.lunchBreakMinutes}m lunch break.`
          );
        }
      }
    }
  }

  // Verify fixed activities
  for (const fa of normalizedInput.fixedActivities || []) {
    const targetDay = dayWiseSchedule.find((d) => d.dayNumber === fa.dayNumber);
    const match = targetDay?.items?.find(
      (it) =>
        it.name.trim().toLowerCase() === fa.name.trim().toLowerCase() &&
        it.startTime === fa.startTime
    );
    if (!match) {
      errors.push(
        `Fixed-time activity "${fa.name}" at Day ${fa.dayNumber} ${fa.startTime} is missing or moved.`
      );
    }
  }

  // Verify sequential rules
  for (const rule of normalizedInput.sequentialRules || []) {
    const before = placedActivitiesByName.get(rule.beforeActivity.trim().toLowerCase());
    const after = placedActivitiesByName.get(rule.afterActivity.trim().toLowerCase());
    if (before && after) {
      const invalidOrder =
        after.dayNumber < before.dayNumber ||
        (after.dayNumber === before.dayNumber && after.startMin < before.endMin);
      if (invalidOrder) {
        errors.push(
          `Sequential rule violated: "${rule.beforeActivity}" must finish before "${rule.afterActivity}" begins.`
        );
      }
    }
  }

  let feasibilityStatus = FEASIBILITY.SMOOTH;
  if (errors.length > 0) {
    feasibilityStatus = FEASIBILITY.INFEASIBLE;
  } else if (warnings.length > 0) {
    feasibilityStatus = FEASIBILITY.TIGHT;
  }

  return {
    passed: errors.length === 0,
    feasibilityStatus,
    errors,
    warnings,
    metrics: {
      totalItems,
      totalActivityMinutes,
      totalBreakMinutes
    }
  };
}
