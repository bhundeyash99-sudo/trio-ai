import { runMastermind } from './mastermind.js';
import { runWorkhorse } from './workhorse.js';
import { runDevilsAdvocate } from './devilsAdvocate.js';
import {
  buildScheduleOptions,
  validateScheduleDeterministically
} from '../engines/schedulingEngine.js';
import { analyzeBudget } from '../engines/budgetEngine.js';
import { runFinalVerification } from '../engines/validationEngine.js';
import { resolveSelectedSchedule } from './scheduleResolution.js';
import { generateStructuredAgentResponse } from '../services/geminiService.js';
import { keyManager as defaultKeyManager } from '../services/keyManager.js';
import { VALID_GEMINI_MODEL_IDS } from '../config/env.js';

export const AGENT_STATUS = {
  WAITING: 'Waiting',
  PLANNING: 'Planning',
  EXECUTING: 'Executing',
  REVIEWING: 'Reviewing',
  REVISING: 'Revising',
  COMPLETED: 'Completed',
  FAILED: 'Failed'
};

export const MAX_REVISION_CYCLES = 3;

function createHistoryEntry(agent, phase, status, message, cycle = 0, meta = null) {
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

function normalizeChecklistItems(rawChecklist = []) {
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

function trackIssueResolution(previousIssues = [], currentIssues = []) {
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

/**
 * Sequential multi-agent orchestration:
 * USER INPUT -> MASTERMIND -> WORKHORSE -> DEVIL'S ADVOCATE ->
 * [up to 3 cycles of WORKHORSE REVISION -> DEVIL'S ADVOCATE RECHECK] ->
 * DETERMINISTIC FINAL VERIFICATION.
 */
export async function executeTrioOrchestration({
  normalizedInput,
  existingState = null,
  userRevisionInstructions = null,
  onProgress = async () => {},
  llmGenerate = generateStructuredAgentResponse,
  userId,
  keyManager = undefined
}) {
  if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'default') {
    const authErr = new Error('Authenticated userId is required for AI orchestration.');
    authErr.code = 'ORCHESTRATION_UNAUTHORIZED';
    authErr.statusCode = 401;
    throw authErr;
  }
  if (existingState?.userId && existingState.userId !== userId) {
    const ownerErr = new Error('Cross-user orchestration context mismatch rejected.');
    ownerErr.code = 'FORBIDDEN';
    ownerErr.statusCode = 403;
    throw ownerErr;
  }
  const manager = keyManager || defaultKeyManager;
  const modelPrefs = await manager.getModelPreferences(userId);
  const buildFallbacks = (primary) => {
    const preferredOrder = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    const pool = [...new Set([...preferredOrder, ...VALID_GEMINI_MODEL_IDS])];
    return pool.filter((id) => id !== primary);
  };
  const authContext = {
    userId,
    manager
  };
  const state = {
    pipelineStatus: 'running',
    error: null,
    agentStatuses: {
      mastermind: existingState?.mastermindOutput ? AGENT_STATUS.COMPLETED : AGENT_STATUS.WAITING,
      workhorse: AGENT_STATUS.WAITING,
      devilsAdvocate: AGENT_STATUS.WAITING
    },
    currentCycle: 0,
    maxCycles: MAX_REVISION_CYCLES,
    executionHistory: [...(existingState?.executionHistory || [])],
    mastermindOutput: existingState?.mastermindOutput || null,
    workhorseOutput: existingState?.workhorseOutput || null,
    devilsAdvocateOutput: existingState?.devilsAdvocateOutput || null,
    revisionCycles: [...(existingState?.revisionCycles || [])],
    resolvedIssues: [...(existingState?.resolvedIssues || [])],
    unresolvedIssues: [],
    scheduleOptions: existingState?.scheduleOptions || null,
    selectedScheduleOption: existingState?.selectedScheduleOption || 'OPTION_A',
    verification: null
  };

  const emit = async () => {
    await onProgress(structuredClone(state));
  };

  try {
    // STAGE 1: MASTERMIND (skip only if revising an already-strategized event unless forced)
    if (!state.mastermindOutput) {
      state.agentStatuses.mastermind = AGENT_STATUS.PLANNING;
      state.executionHistory.push(
        createHistoryEntry(
          'MASTERMIND',
          'Strategy & Decomposition',
          AGENT_STATUS.PLANNING,
          `Analyzing "${normalizedInput.eventName}" (${normalizedInput.eventType}, ${normalizedInput.guestCount} guests, ${normalizedInput.durationDays} day(s)).`
        )
      );
      await emit();

      const mmRes = await runMastermind(normalizedInput, llmGenerate, {
        ...authContext,
        model: modelPrefs.agentModels.mastermind,
        fallbackModels: buildFallbacks(modelPrefs.agentModels.mastermind)
      });
      state.mastermindOutput = mmRes.data;
      state.agentStatuses.mastermind = AGENT_STATUS.COMPLETED;
      state.executionHistory.push(
        createHistoryEntry(
          'MASTERMIND',
          'Strategy & Decomposition',
          AGENT_STATUS.COMPLETED,
          `Identified ${mmRes.data.activities.length} core activities, ${mmRes.data.taskBreakdown.length} breakdown tasks, and ${mmRes.data.schedulingConstraints.length} constraints.`,
          0,
          { model: mmRes.modelUsed }
        )
      );
      await emit();
    }

    // Build deterministic Option A & Option B schedule comparison from Mastermind output
    state.scheduleOptions = buildScheduleOptions(normalizedInput, state.mastermindOutput);
    await emit();

    // STAGE 2: WORKHORSE INITIAL EXECUTION (or user-requested revision)
    const isInitialRun = !state.workhorseOutput;
    state.agentStatuses.workhorse = isInitialRun ? AGENT_STATUS.EXECUTING : AGENT_STATUS.REVISING;
    state.executionHistory.push(
      createHistoryEntry(
        'WORKHORSE',
        isInitialRun ? 'Initial Plan Execution' : 'User-Requested Revision',
        state.agentStatuses.workhorse,
        isInitialRun
          ? 'Building day-wise schedule, programmatic budget draft, and preparation checklist.'
          : `Revising event plan based on updated instructions.`
      )
    );
    await emit();

    const whInitial = await runWorkhorse(
      {
        normalizedInput,
        mastermindOutput: state.mastermindOutput,
        scheduleBlueprint: state.scheduleOptions.optionA,
        previousWorkhorseOutput: state.workhorseOutput,
        devilsAdvocateFeedback: state.devilsAdvocateOutput,
        userRevisionInstructions,
        cycle: isInitialRun ? 0 : state.revisionCycles.length + 1
      },
      llmGenerate,
      {
        ...authContext,
        model: modelPrefs.agentModels.workhorse,
        fallbackModels: buildFallbacks(modelPrefs.agentModels.workhorse)
      }
    );

    state.workhorseOutput = whInitial.data;
    state.agentStatuses.workhorse = AGENT_STATUS.COMPLETED;
    state.executionHistory.push(
      createHistoryEntry(
        'WORKHORSE',
        isInitialRun ? 'Initial Plan Execution' : 'User-Requested Revision',
        AGENT_STATUS.COMPLETED,
        `Generated ${whInitial.data.dayWiseSchedule.length}-day schedule, ${whInitial.data.budgetAllocation.length} budget categories, and ${whInitial.data.preparationChecklist.length} checklist tasks.${whInitial.fallbackFrom ? ` (Fallback from ${whInitial.fallbackFrom} to ${whInitial.modelUsed})` : ''}`,
        0,
        { model: whInitial.modelUsed, fallbackFrom: whInitial.fallbackFrom || null }
      )
    );
    await emit();

    // STAGE 3: DEVIL'S ADVOCATE AUDIT + REVISION LOOP (Max 3 revision cycles)
    let previousIssuesSnapshot = [];

    for (let cycle = 0; cycle <= MAX_REVISION_CYCLES; cycle++) {
      state.currentCycle = cycle;

      const preScheduleCheck = validateScheduleDeterministically(
        normalizedInput,
        state.workhorseOutput.dayWiseSchedule,
        normalizedInput.durationDays
      );
      const preBudgetCheck = analyzeBudget(
        normalizedInput,
        state.workhorseOutput.budgetAllocation
      );

      state.agentStatuses.devilsAdvocate = AGENT_STATUS.REVIEWING;
      state.executionHistory.push(
        createHistoryEntry(
          "DEVIL'S ADVOCATE",
          `Independent Audit (Cycle ${cycle + 1})`,
          AGENT_STATUS.REVIEWING,
          'Checking budget math, overlaps, hard time windows, breaks, transitions, and dependencies.',
          cycle
        )
      );
      await emit();

      const daRes = await runDevilsAdvocate(
        {
          normalizedInput,
          mastermindOutput: state.mastermindOutput,
          workhorseOutput: state.workhorseOutput,
          programmaticScheduleCheck: preScheduleCheck,
          programmaticBudgetCheck: preBudgetCheck,
          cycle
        },
        llmGenerate,
        {
          ...authContext,
          model: modelPrefs.agentModels.devilsAdvocate,
          fallbackModels: buildFallbacks(modelPrefs.agentModels.devilsAdvocate)
        }
      );

      state.devilsAdvocateOutput = daRes.data;
      const issues = daRes.data.issues || [];
      const mandatoryIssues = issues.filter(
        (i) => i.mandatoryRevision || i.severity === 'Critical' || i.severity === 'High'
      );

      if (cycle > 0) {
        const { resolvedIssues, unresolvedIssues } = trackIssueResolution(
          previousIssuesSnapshot,
          issues
        );
        state.resolvedIssues = [...state.resolvedIssues, ...resolvedIssues];
        state.unresolvedIssues = unresolvedIssues;
      } else {
        state.unresolvedIssues = issues.map((i) => ({ ...i, status: 'Open' }));
      }

      const deterministicFailures = [
        ...preScheduleCheck.errors,
        ...preBudgetCheck.validation.errors
      ];

      state.revisionCycles.push({
        cycleNumber: cycle + 1,
        timestamp: new Date().toISOString(),
        assessment: daRes.data.overallAssessment,
        issueCount: issues.length,
        mandatoryIssueCount: mandatoryIssues.length,
        deterministicErrorCount: deterministicFailures.length,
        auditSummary: daRes.data.auditSummary,
        issuesSnapshot: issues
      });

      const needsRevision =
        mandatoryIssues.length > 0 ||
        deterministicFailures.length > 0 ||
        daRes.data.overallAssessment !== 'APPROVED';

      state.agentStatuses.devilsAdvocate = AGENT_STATUS.COMPLETED;
      state.executionHistory.push(
        createHistoryEntry(
          "DEVIL'S ADVOCATE",
          `Independent Audit (Cycle ${cycle + 1})`,
          AGENT_STATUS.COMPLETED,
          `Audit assessment: ${daRes.data.overallAssessment}. Found ${issues.length} issue(s) (${mandatoryIssues.length} mandatory) and ${deterministicFailures.length} deterministic error(s).`,
          cycle,
          { model: daRes.modelUsed }
        )
      );
      await emit();

      if (!needsRevision) {
        break;
      }

      if (cycle === MAX_REVISION_CYCLES) {
        state.executionHistory.push(
          createHistoryEntry(
            'ORCHESTRATOR',
            'Revision Cap Reached',
            AGENT_STATUS.COMPLETED,
            `Reached maximum of ${MAX_REVISION_CYCLES} revision cycles. Unresolved issues remain surfaced transparently.`,
            cycle
          )
        );
        await emit();
        break;
      }

      // Trigger WORKHORSE REVISION
      previousIssuesSnapshot = issues;
      state.agentStatuses.workhorse = AGENT_STATUS.REVISING;
      state.executionHistory.push(
        createHistoryEntry(
          'WORKHORSE',
          `Revision Cycle ${cycle + 1}`,
          AGENT_STATUS.REVISING,
          `Addressing ${mandatoryIssues.length} mandatory AI audit issue(s) and ${deterministicFailures.length} programmatic error(s).`,
          cycle + 1
        )
      );
      await emit();

      const whRevised = await runWorkhorse(
        {
          normalizedInput,
          mastermindOutput: state.mastermindOutput,
          scheduleBlueprint: state.scheduleOptions.optionA,
          previousWorkhorseOutput: state.workhorseOutput,
          devilsAdvocateFeedback: daRes.data,
          programmaticErrors: deterministicFailures,
          cycle: cycle + 1
        },
        llmGenerate,
        {
          ...authContext,
          model: modelPrefs.agentModels.workhorse,
          fallbackModels: buildFallbacks(modelPrefs.agentModels.workhorse)
        }
      );

      state.workhorseOutput = whRevised.data;
      state.agentStatuses.workhorse = AGENT_STATUS.COMPLETED;
      state.executionHistory.push(
        createHistoryEntry(
          'WORKHORSE',
          `Revision Cycle ${cycle + 1}`,
          AGENT_STATUS.COMPLETED,
          `Submitted revised schedule and budget for Devil's Advocate recheck.`,
          cycle + 1,
          { model: whRevised.modelUsed }
        )
      );
      await emit();
    }

    // STAGE 4: FINAL DETERMINISTIC VERIFICATION
    const { activeSchedule, activeDurationDays } = resolveSelectedSchedule({
      input: normalizedInput,
      workhorseOutput: state.workhorseOutput,
      scheduleOptions: state.scheduleOptions,
      selectedScheduleOption: state.selectedScheduleOption
    });

    state.verification = runFinalVerification({
      normalizedInput,
      activeSchedule,
      activeDurationDays,
      rawBudgetAllocation: state.workhorseOutput.budgetAllocation,
      devilsAdvocateOutput: state.devilsAdvocateOutput,
      revisionHistory: state.revisionCycles
    });

    // Ensure checklist items are normalized with completion flags
    state.checklist = normalizeChecklistItems(state.workhorseOutput.preparationChecklist);
    state.pipelineStatus = 'completed';
    state.executionHistory.push(
      createHistoryEntry(
        'VERIFIER',
        'Final Verification',
        AGENT_STATUS.COMPLETED,
        `Final verification status: ${state.verification.verificationStatus}. ${state.verification.verificationSummary}`,
        state.currentCycle
      )
    );
    await emit();

    return state;
  } catch (err) {
    state.pipelineStatus = 'failed';
    state.error = {
      message: err.message || 'Multi-agent orchestration failed.',
      code: err.code || 'ORCHESTRATION_FAILED'
    };

    for (const key of ['mastermind', 'workhorse', 'devilsAdvocate']) {
      if (
        state.agentStatuses[key] !== AGENT_STATUS.COMPLETED &&
        state.agentStatuses[key] !== AGENT_STATUS.WAITING
      ) {
        state.agentStatuses[key] = AGENT_STATUS.FAILED;
      }
    }

    state.executionHistory.push(
      createHistoryEntry(
        'ORCHESTRATOR',
        'Pipeline Error',
        AGENT_STATUS.FAILED,
        err.message || 'Orchestration halted due to error.',
        state.currentCycle,
        { code: err.code }
      )
    );
    await emit();
    throw err;
  }
}
