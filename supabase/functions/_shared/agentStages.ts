import {
  DEVILS_ADVOCATE_RESPONSE_SCHEMA,
  DEVILS_ADVOCATE_SYSTEM_INSTRUCTION,
  MASTERMIND_RESPONSE_SCHEMA,
  MASTERMIND_SYSTEM_INSTRUCTION,
  WORKHORSE_RESPONSE_SCHEMA,
  WORKHORSE_SYSTEM_INSTRUCTION
} from './prompts/agentPrompts.ts';
import {
  devilsAdvocateOutputSchema,
  mastermindOutputSchema,
  workhorseOutputSchema
} from './schemas/agentOutputSchemas.ts';
import { analyzeBudget } from './engines/budgetEngine.ts';
import { buildScheduleOptions, validateScheduleDeterministically } from './engines/schedulingEngine.ts';
import { resolveSelectedSchedule } from './engines/scheduleResolution.ts';
import { runFinalVerification } from './engines/validationEngine.ts';
import { generateStructuredAgentResponse } from './gemini.ts';
import type { GeminiCaller } from './gemini.ts';
import { VALID_GEMINI_MODEL_IDS } from './models.ts';

export const AGENT_STATUS = {
  WAITING: 'Waiting',
  PLANNING: 'Planning',
  EXECUTING: 'Executing',
  REVIEWING: 'Reviewing',
  REVISING: 'Revising',
  COMPLETED: 'Completed',
  FAILED: 'Failed'
} as const;

export const MAX_REVISION_CYCLES = 3;

export type PipelineStage =
  | 'mastermind'
  | 'workhorse_initial'
  | 'devils_advocate'
  | 'workhorse_revision'
  | 'finalize';

export function buildFallbacks(primary: string): string[] {
  const preferredOrder = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  const pool = [...new Set([...preferredOrder, ...VALID_GEMINI_MODEL_IDS])];
  return pool.filter((id) => id !== primary);
}

export function createHistoryEntry(
  agent: string,
  phase: string,
  status: string,
  message: string,
  cycle = 0,
  meta: unknown = null
) {
  return {
    timestamp: new Date().toISOString(),
    agent,
    phase,
    status,
    cycle,
    message,
    meta
  };
}

export function normalizeChecklistItems(rawChecklist: any[] = []) {
  return rawChecklist.map((item, idx) => ({
    id: item.id || `chk-${idx + 1}`,
    taskName: item.taskName,
    description: item.description || '',
    category: item.category || 'Before the event',
    priority: item.priority || 'Medium',
    assignedResponsibility: item.assignedResponsibility || 'Event Coordinator',
    deadlineDaysBefore: Number.isFinite(item.deadlineDaysBefore) ? item.deadlineDaysBefore : 3,
    deadlineLabel: item.deadlineLabel || 'Before event',
    completed: Boolean(item.completed)
  }));
}

export function trackIssueResolution(previousIssues: any[] = [], currentIssues: any[] = []) {
  const currentDescriptions = new Set(
    currentIssues.map((i) => `${i.affectedTask}::${i.issueDescription}`.toLowerCase())
  );
  const currentIds = new Set(currentIssues.map((i) => i.issueId));

  const resolvedIssues = previousIssues
    .filter(
      (prev) =>
        !currentIds.has(prev.issueId) &&
        !currentDescriptions.has(`${prev.affectedTask}::${prev.issueDescription}`.toLowerCase())
    )
    .map((prev) => ({ ...prev, status: 'Resolved' }));

  const unresolvedIssues = currentIssues.map((curr) => ({ ...curr, status: 'Open' }));
  return { resolvedIssues, unresolvedIssues };
}

export async function executeSinglePipelineStage({
  stage,
  cycle,
  event,
  job,
  apiKey,
  modelPrefs,
  onStatusUpdate,
  callGemini
}: {
  stage: PipelineStage;
  cycle: number;
  event: any;
  job: { instructions?: string | null; jobType: 'generate' | 'revise' };
  apiKey: string;
  modelPrefs: { agentModels: { mastermind: string; workhorse: string; devilsAdvocate: string } };
  onStatusUpdate?: (patch: { status: string; error: string | null }) => Promise<void>;
  callGemini?: GeminiCaller;
}): Promise<{
  alreadyCompleted?: boolean;
  nextStage: PipelineStage | 'completed';
  nextCycle: number;
  eventPatch: Record<string, unknown>;
  newLogs: any[];
  newRevisionCycle?: any;
  newChecklist?: any[];
}> {
  const normalizedInput = event.input;
  const nextAgentStatuses = { ...(event.agentStatuses || {}) };
  const newLogs: any[] = [];

  if (stage === 'mastermind') {
    // Idempotency guard: never repeat completed Mastermind stage
    if (event.mastermindOutput) {
      const scheduleOptions =
        event.scheduleOptions || buildScheduleOptions(normalizedInput, event.mastermindOutput);
      return {
        alreadyCompleted: true,
        nextStage: 'workhorse_initial',
        nextCycle: 0,
        eventPatch: { scheduleOptions },
        newLogs
      };
    }

    const userPrompt = `Plan the strategy and breakdown for this event:
${JSON.stringify(normalizedInput, null, 2)}

Requirements:
- Distribute activities across consecutive days (${normalizedInput.eventDates.join(', ')}).
- Include every fixed activity from fixedActivities as an activity with isFixed=true and fixedStartTime set.
- Respect knownActivityDurations exactly (with isEstimatedDuration=false) and mark AI-estimated durations with isEstimatedDuration=true.
- Respect sequentialRules in dependencies.`;

    const mmRes = await generateStructuredAgentResponse({
      agentName: 'MASTERMIND',
      systemInstruction: MASTERMIND_SYSTEM_INSTRUCTION,
      userPrompt,
      responseSchema: MASTERMIND_RESPONSE_SCHEMA,
      zodSchema: mastermindOutputSchema,
      temperature: 0.25,
      model: modelPrefs.agentModels.mastermind,
      fallbackModels: buildFallbacks(modelPrefs.agentModels.mastermind),
      userId: event.userId,
      apiKey,
      onStatusUpdate,
      callGemini
    });

    const scheduleOptions = buildScheduleOptions(normalizedInput, mmRes.data);
    nextAgentStatuses.mastermind = AGENT_STATUS.COMPLETED;
    nextAgentStatuses.workhorse = AGENT_STATUS.EXECUTING;

    newLogs.push(
      createHistoryEntry(
        'MASTERMIND',
        'Strategy & Decomposition',
        AGENT_STATUS.COMPLETED,
        `Identified ${mmRes.data.activities.length} core activities, ${mmRes.data.taskBreakdown.length} breakdown tasks, and ${mmRes.data.schedulingConstraints.length} constraints.`,
        0,
        { model: mmRes.modelUsed }
      ),
      createHistoryEntry(
        'WORKHORSE',
        'Initial Plan Execution',
        AGENT_STATUS.EXECUTING,
        'Building day-wise schedule, programmatic budget draft, and preparation checklist.',
        0
      )
    );

    return {
      nextStage: 'workhorse_initial',
      nextCycle: 0,
      eventPatch: {
        mastermindOutput: mmRes.data,
        scheduleOptions,
        agentStatuses: nextAgentStatuses
      },
      newLogs
    };
  }

  if (stage === 'workhorse_initial') {
    const isInitialRun = !event.workhorseOutput;
    const scheduleBlueprint =
      event.scheduleOptions?.optionA ||
      buildScheduleOptions(normalizedInput, event.mastermindOutput).optionA;

    const revisionBlock =
      !isInitialRun || job.instructions
        ? `PREVIOUS WORKHORSE PLAN:
${JSON.stringify(event.workhorseOutput)}

DEVIL'S ADVOCATE FINDINGS TO RESOLVE:
${JSON.stringify(event.devilsAdvocateOutput)}

PROGRAMMATIC VALIDATION ERRORS THAT MUST BE FIXED:
${JSON.stringify([])}

${job.instructions ? `ADDITIONAL USER REVISION REQUEST:\n${job.instructions}` : ''}`
        : '';

    const userPrompt = `Create ${!isInitialRun || job.instructions ? 'a REVISED' : 'the'} complete execution plan for this event.

ORIGINAL USER REQUIREMENTS:
${JSON.stringify(normalizedInput)}

MASTERMIND STRATEGIC BREAKDOWN:
${JSON.stringify(event.mastermindOutput)}

DETERMINISTIC SCHEDULE REFERENCE (Option A adheres to user's requested duration/windows):
${JSON.stringify(scheduleBlueprint)}

${revisionBlock}

MANDATORY EXECUTION RULES:
- Use exact consecutive dates: ${normalizedInput.eventDates.join(', ')}.
- Ensure every schedule item has valid HH:MM startTime and endTime with durationMinutes = end - start.
- Never violate daily earliestPermittedStart / latestPermittedFinish hard limits.
- Never exceed totalBudget (${normalizedInput.totalBudget} ${normalizedInput.currency}). Include an Emergency reserve (at least 5-8%).
- Include setup, cleanup, required breaks (lunch/dinner/refreshments), and transition buffers.
- Mark all costs as estimates (isEstimate: true).`;

    const whRes = await generateStructuredAgentResponse({
      agentName: 'WORKHORSE',
      systemInstruction: WORKHORSE_SYSTEM_INSTRUCTION,
      userPrompt,
      responseSchema: WORKHORSE_RESPONSE_SCHEMA,
      zodSchema: workhorseOutputSchema,
      temperature: 0.2,
      model: modelPrefs.agentModels.workhorse,
      fallbackModels: buildFallbacks(modelPrefs.agentModels.workhorse),
      userId: event.userId,
      apiKey,
      onStatusUpdate,
      callGemini
    });

    nextAgentStatuses.workhorse = AGENT_STATUS.COMPLETED;
    nextAgentStatuses.devilsAdvocate = AGENT_STATUS.REVIEWING;

    newLogs.push(
      createHistoryEntry(
        'WORKHORSE',
        isInitialRun ? 'Initial Plan Execution' : 'User-Requested Revision',
        AGENT_STATUS.COMPLETED,
        `Generated ${whRes.data.dayWiseSchedule.length}-day schedule, ${whRes.data.budgetAllocation.length} budget categories, and ${whRes.data.preparationChecklist.length} checklist tasks.${whRes.fallbackFrom ? ` (Fallback from ${whRes.fallbackFrom} to ${whRes.modelUsed})` : ''}`,
        0,
        { model: whRes.modelUsed, fallbackFrom: whRes.fallbackFrom || null }
      ),
      createHistoryEntry(
        "DEVIL'S ADVOCATE",
        'Independent Audit (Cycle 1)',
        AGENT_STATUS.REVIEWING,
        'Checking budget math, overlaps, hard time windows, breaks, transitions, and dependencies.',
        0
      )
    );

    return {
      nextStage: 'devils_advocate',
      nextCycle: 0,
      eventPatch: {
        workhorseOutput: whRes.data,
        agentStatuses: nextAgentStatuses,
        currentCycle: 0
      },
      newLogs
    };
  }

  if (stage === 'devils_advocate') {
    const existingCycles = event.revisionCycles || [];
    if (existingCycles.some((c: any) => c.cycleNumber === cycle + 1 && job.jobType === 'generate')) {
      const last = existingCycles.find((c: any) => c.cycleNumber === cycle + 1);
      const needsRev =
        (last?.mandatoryIssueCount || 0) > 0 ||
        (last?.deterministicErrorCount || 0) > 0 ||
        last?.assessment !== 'APPROVED';
      if (!needsRev || cycle >= MAX_REVISION_CYCLES) {
        return {
          alreadyCompleted: true,
          nextStage: 'finalize',
          nextCycle: cycle,
          eventPatch: {},
          newLogs
        };
      }
      return {
        alreadyCompleted: true,
        nextStage: 'workhorse_revision',
        nextCycle: cycle + 1,
        eventPatch: {},
        newLogs
      };
    }

    const preScheduleCheck = validateScheduleDeterministically(
      normalizedInput,
      event.workhorseOutput.dayWiseSchedule,
      normalizedInput.durationDays
    );
    const preBudgetCheck = analyzeBudget(normalizedInput, event.workhorseOutput.budgetAllocation);

    const daPrompt = `Independently audit Workhorse's execution plan (Audit Cycle #${cycle + 1}).

ORIGINAL USER REQUIREMENTS:
${JSON.stringify(normalizedInput, null, 2)}

MASTERMIND STRATEGY:
${JSON.stringify(event.mastermindOutput, null, 2)}

WORKHORSE EXECUTION PLAN TO AUDIT:
${JSON.stringify(event.workhorseOutput, null, 2)}

DETERMINISTIC PRE-CHECK RESULTS:
Schedule Check: ${JSON.stringify(preScheduleCheck, null, 2)}
Budget Check: ${JSON.stringify(preBudgetCheck, null, 2)}

AUDIT INSTRUCTIONS:
- Verify all deterministic errors/warnings are captured as formal issues if unresolved.
- Inspect activity durations against guest count (${normalizedInput.guestCount}) and event type (${normalizedInput.eventType}).
- Verify fixed activities, breaks, setup, cleanup, transition gaps, dependencies, and budget sufficiency.
- Never rubber-stamp. Only return overallAssessment="APPROVED" if zero mandatory revisions remain.`;

    const daRes = await generateStructuredAgentResponse({
      agentName: "DEVIL'S ADVOCATE",
      systemInstruction: DEVILS_ADVOCATE_SYSTEM_INSTRUCTION,
      userPrompt: daPrompt,
      responseSchema: DEVILS_ADVOCATE_RESPONSE_SCHEMA,
      zodSchema: devilsAdvocateOutputSchema,
      temperature: 0.2,
      model: modelPrefs.agentModels.devilsAdvocate,
      fallbackModels: buildFallbacks(modelPrefs.agentModels.devilsAdvocate),
      userId: event.userId,
      apiKey,
      onStatusUpdate,
      callGemini
    });

    const issues = daRes.data.issues || [];
    const mandatoryIssues = issues.filter(
      (i: any) => i.mandatoryRevision || i.severity === 'Critical' || i.severity === 'High'
    );
    const deterministicFailures = [...preScheduleCheck.errors, ...preBudgetCheck.validation.errors];

    let resolvedIssues = event.resolvedIssues || [];
    let unresolvedIssues: any[];
    if (cycle > 0 && event.devilsAdvocateOutput?.issues) {
      const tracked = trackIssueResolution(event.devilsAdvocateOutput.issues, issues);
      resolvedIssues = [...resolvedIssues, ...tracked.resolvedIssues];
      unresolvedIssues = tracked.unresolvedIssues;
    } else {
      unresolvedIssues = issues.map((i: any) => ({ ...i, status: 'Open' }));
    }

    const revisionCycle = {
      cycleNumber: cycle + 1,
      timestamp: new Date().toISOString(),
      assessment: daRes.data.overallAssessment,
      issueCount: issues.length,
      mandatoryIssueCount: mandatoryIssues.length,
      deterministicErrorCount: deterministicFailures.length,
      auditSummary: daRes.data.auditSummary,
      issuesSnapshot: issues
    };

    const needsRevision =
      mandatoryIssues.length > 0 ||
      deterministicFailures.length > 0 ||
      daRes.data.overallAssessment !== 'APPROVED';

    nextAgentStatuses.devilsAdvocate = AGENT_STATUS.COMPLETED;

    newLogs.push(
      createHistoryEntry(
        "DEVIL'S ADVOCATE",
        `Independent Audit (Cycle ${cycle + 1})`,
        AGENT_STATUS.COMPLETED,
        `Audit assessment: ${daRes.data.overallAssessment}. Found ${issues.length} issue(s) (${mandatoryIssues.length} mandatory) and ${deterministicFailures.length} deterministic error(s).`,
        cycle,
        { model: daRes.modelUsed }
      )
    );

    if (!needsRevision) {
      return {
        nextStage: 'finalize',
        nextCycle: cycle,
        eventPatch: {
          devilsAdvocateOutput: daRes.data,
          resolvedIssues,
          unresolvedIssues,
          currentCycle: cycle,
          agentStatuses: nextAgentStatuses
        },
        newRevisionCycle: revisionCycle,
        newLogs
      };
    }

    if (cycle >= MAX_REVISION_CYCLES) {
      newLogs.push(
        createHistoryEntry(
          'ORCHESTRATOR',
          'Revision Cap Reached',
          AGENT_STATUS.COMPLETED,
          `Reached maximum of ${MAX_REVISION_CYCLES} revision cycles. Unresolved issues remain surfaced transparently.`,
          cycle
        )
      );
      return {
        nextStage: 'finalize',
        nextCycle: cycle,
        eventPatch: {
          devilsAdvocateOutput: daRes.data,
          resolvedIssues,
          unresolvedIssues,
          currentCycle: cycle,
          agentStatuses: nextAgentStatuses
        },
        newRevisionCycle: revisionCycle,
        newLogs
      };
    }

    nextAgentStatuses.workhorse = AGENT_STATUS.REVISING;
    newLogs.push(
      createHistoryEntry(
        'WORKHORSE',
        `Revision Cycle ${cycle + 1}`,
        AGENT_STATUS.REVISING,
        `Addressing ${mandatoryIssues.length} mandatory AI audit issue(s) and ${deterministicFailures.length} programmatic error(s).`,
        cycle + 1
      )
    );

    return {
      nextStage: 'workhorse_revision',
      nextCycle: cycle + 1,
      eventPatch: {
        devilsAdvocateOutput: daRes.data,
        resolvedIssues,
        unresolvedIssues,
        currentCycle: cycle + 1,
        agentStatuses: nextAgentStatuses
      },
      newRevisionCycle: revisionCycle,
      newLogs
    };
  }

  if (stage === 'workhorse_revision') {
    const preScheduleCheck = validateScheduleDeterministically(
      normalizedInput,
      event.workhorseOutput.dayWiseSchedule,
      normalizedInput.durationDays
    );
    const preBudgetCheck = analyzeBudget(normalizedInput, event.workhorseOutput.budgetAllocation);
    const deterministicFailures = [...preScheduleCheck.errors, ...preBudgetCheck.validation.errors];
    const scheduleBlueprint =
      event.scheduleOptions?.optionA ||
      buildScheduleOptions(normalizedInput, event.mastermindOutput).optionA;

    const userPrompt = `Create a REVISED complete execution plan for this event.

ORIGINAL USER REQUIREMENTS:
${JSON.stringify(normalizedInput)}

MASTERMIND STRATEGIC BREAKDOWN:
${JSON.stringify(event.mastermindOutput)}

DETERMINISTIC SCHEDULE REFERENCE (Option A adheres to user's requested duration/windows):
${JSON.stringify(scheduleBlueprint)}

PREVIOUS WORKHORSE PLAN:
${JSON.stringify(event.workhorseOutput)}

DEVIL'S ADVOCATE FINDINGS TO RESOLVE:
${JSON.stringify(event.devilsAdvocateOutput)}

PROGRAMMATIC VALIDATION ERRORS THAT MUST BE FIXED:
${JSON.stringify(deterministicFailures)}

MANDATORY EXECUTION RULES:
- Use exact consecutive dates: ${normalizedInput.eventDates.join(', ')}.
- Ensure every schedule item has valid HH:MM startTime and endTime with durationMinutes = end - start.
- Never violate daily earliestPermittedStart / latestPermittedFinish hard limits.
- Never exceed totalBudget (${normalizedInput.totalBudget} ${normalizedInput.currency}). Include an Emergency reserve (at least 5-8%).
- Include setup, cleanup, required breaks (lunch/dinner/refreshments), and transition buffers.
- Mark all costs as estimates (isEstimate: true).`;

    const whRev = await generateStructuredAgentResponse({
      agentName: 'WORKHORSE',
      systemInstruction: WORKHORSE_SYSTEM_INSTRUCTION,
      userPrompt,
      responseSchema: WORKHORSE_RESPONSE_SCHEMA,
      zodSchema: workhorseOutputSchema,
      temperature: 0.2,
      model: modelPrefs.agentModels.workhorse,
      fallbackModels: buildFallbacks(modelPrefs.agentModels.workhorse),
      userId: event.userId,
      apiKey,
      onStatusUpdate,
      callGemini
    });

    nextAgentStatuses.workhorse = AGENT_STATUS.COMPLETED;
    nextAgentStatuses.devilsAdvocate = AGENT_STATUS.REVIEWING;

    newLogs.push(
      createHistoryEntry(
        'WORKHORSE',
        `Revision Cycle ${cycle}`,
        AGENT_STATUS.COMPLETED,
        `Submitted revised schedule and budget for Devil's Advocate recheck.`,
        cycle,
        { model: whRev.modelUsed }
      ),
      createHistoryEntry(
        "DEVIL'S ADVOCATE",
        `Independent Audit (Cycle ${cycle + 1})`,
        AGENT_STATUS.REVIEWING,
        'Checking budget math, overlaps, hard time windows, breaks, transitions, and dependencies.',
        cycle
      )
    );

    return {
      nextStage: 'devils_advocate',
      nextCycle: cycle,
      eventPatch: {
        workhorseOutput: whRev.data,
        agentStatuses: nextAgentStatuses
      },
      newLogs
    };
  }

  // stage === 'finalize'
  const { activeSchedule, activeDurationDays } = resolveSelectedSchedule({
    input: normalizedInput,
    workhorseOutput: event.workhorseOutput,
    scheduleOptions: event.scheduleOptions,
    selectedScheduleOption: event.selectedScheduleOption || 'OPTION_A'
  });

  const verification = runFinalVerification({
    normalizedInput,
    activeSchedule,
    activeDurationDays,
    rawBudgetAllocation: event.workhorseOutput.budgetAllocation,
    devilsAdvocateOutput: event.devilsAdvocateOutput,
    revisionHistory: event.revisionCycles || []
  });

  const newChecklist = normalizeChecklistItems(event.workhorseOutput.preparationChecklist);
  newLogs.push(
    createHistoryEntry(
      'VERIFIER',
      'Final Verification',
      AGENT_STATUS.COMPLETED,
      `Final verification status: ${verification.verificationStatus}. ${verification.verificationSummary}`,
      cycle
    )
  );

  return {
    nextStage: 'completed',
    nextCycle: cycle,
    eventPatch: {
      verification,
      verificationStatus: verification.verificationStatus,
      pipelineStatus: 'completed',
      error: null
    },
    newChecklist,
    newLogs
  };
}
