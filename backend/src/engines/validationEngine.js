import { validateScheduleDeterministically, FEASIBILITY } from './schedulingEngine.js';
import { analyzeBudget } from './budgetEngine.js';

export const VERIFICATION_STATUS = {
  VERIFIED: 'VERIFIED',
  NEEDS_ATTENTION: 'NEEDS_ATTENTION',
  UNVERIFIED: 'UNVERIFIED'
};

/**
 * Combines AI Review (Devil's Advocate) + Programmatic Validation (Budget, Scheduling, Resources)
 * to determine truthful Final Verification status.
 *
 * A plan receives VERIFIED ONLY when:
 * 1. All mandatory deterministic checks pass (budget & schedule & resources).
 * 2. Schedule feasibility is not INFEASIBLE.
 * 3. No unresolved Critical issues remain from Devil's Advocate.
 */
export function runFinalVerification({
  normalizedInput,
  activeSchedule,
  activeDurationDays,
  rawBudgetAllocation,
  devilsAdvocateOutput,
  revisionHistory = []
}) {
  const scheduleValidation = validateScheduleDeterministically(
    normalizedInput,
    activeSchedule,
    activeDurationDays
  );

  const budgetAnalysis = analyzeBudget(normalizedInput, rawBudgetAllocation);

  const aiIssues = devilsAdvocateOutput?.issues || [];
  const unresolvedCritical = aiIssues.filter((i) => i.severity === 'Critical');
  const unresolvedHigh = aiIssues.filter((i) => i.severity === 'High');

  const deterministicChecks = [
    {
      id: 'budget-limit',
      domain: 'Budget',
      label: 'Total allocated amount within budget limit',
      passed: !budgetAnalysis.isOverspent && budgetAnalysis.totalAllocated > 0,
      detail: budgetAnalysis.isOverspent
        ? `Overspent by ${budgetAnalysis.currency} ${budgetAnalysis.overspentAmount.toLocaleString()}`
        : `Allocated ${budgetAnalysis.currency} ${budgetAnalysis.totalAllocated.toLocaleString()} of ${budgetAnalysis.currency} ${budgetAnalysis.totalBudget.toLocaleString()} (Remaining: ${budgetAnalysis.currency} ${budgetAnalysis.remainingBalance.toLocaleString()})`
    },
    {
      id: 'schedule-dates',
      domain: 'Scheduling',
      label: 'Consecutive event dates preserved',
      passed: !scheduleValidation.errors.some((e) => e.includes('consecutive') || e.includes('Scheduled dates')),
      detail:
        scheduleValidation.errors.find((e) => e.includes('consecutive') || e.includes('Scheduled dates')) ||
        `All ${activeDurationDays || normalizedInput.durationDays} date(s) are consecutive`
    },
    {
      id: 'schedule-hard-windows',
      domain: 'Scheduling',
      label: 'Hard earliest/latest time restrictions obeyed',
      passed: !scheduleValidation.errors.some((e) => e.includes('hard restriction')),
      detail:
        scheduleValidation.errors.find((e) => e.includes('hard restriction')) ||
        'All scheduled items fall inside daily permitted windows'
    },
    {
      id: 'schedule-overlaps-resources',
      domain: 'Resources',
      label: 'No unauthorized overlaps or resource conflicts',
      passed: !scheduleValidation.errors.some(
        (e) => e.includes('overlap') || e.includes('resource conflict') || e.includes('parallel tracks')
      ),
      detail:
        scheduleValidation.errors.find(
          (e) => e.includes('overlap') || e.includes('resource conflict') || e.includes('parallel tracks')
        ) || 'No conflicting overlaps or shared resource collisions'
    },
    {
      id: 'schedule-dependencies-fixed',
      domain: 'Scheduling',
      label: 'Fixed activities and sequential dependencies honored',
      passed: !scheduleValidation.errors.some(
        (e) => e.includes('Fixed-time') || e.includes('Sequential rule')
      ),
      detail:
        scheduleValidation.errors.find(
          (e) => e.includes('Fixed-time') || e.includes('Sequential rule')
        ) || 'Fixed sessions and ordering rules satisfied'
    }
  ];

  const allDeterministicPassed = deterministicChecks.every((c) => c.passed);
  const aiReviewPassed = unresolvedCritical.length === 0;
  const notInfeasible = scheduleValidation.feasibilityStatus !== FEASIBILITY.INFEASIBLE;

  let verificationStatus = VERIFICATION_STATUS.VERIFIED;
  let verificationSummary =
    'All programmatic checks (budget, schedule, resources) passed with zero unresolved critical AI audit issues.';

  if (!allDeterministicPassed || !notInfeasible || !aiReviewPassed) {
    verificationStatus = VERIFICATION_STATUS.UNVERIFIED;
    const reasons = [];
    if (!allDeterministicPassed) reasons.push('programmatic validation checks failed');
    if (!notInfeasible) reasons.push('schedule is infeasible');
    if (!aiReviewPassed) reasons.push(`${unresolvedCritical.length} unresolved Critical AI audit issue(s)`);
    verificationSummary = `Verification failed: ${reasons.join('; ')}.`;
  } else if (
    scheduleValidation.warnings.length > 0 ||
    budgetAnalysis.validation.warnings.length > 0 ||
    unresolvedHigh.length > 0
  ) {
    verificationStatus = VERIFICATION_STATUS.NEEDS_ATTENTION;
    verificationSummary =
      'Mandatory deterministic checks passed, but warnings or high-priority recommendations require user review.';
  }

  return {
    verificationStatus,
    verificationSummary,
    layers: {
      aiReview: {
        status:
          unresolvedCritical.length > 0
            ? 'CRITICAL_ISSUES_OPEN'
            : unresolvedHigh.length > 0
              ? 'WARNINGS_OPEN'
              : 'PASSED',
        overallAssessment: devilsAdvocateOutput?.overallAssessment || 'NOT_RUN',
        criticalCount: unresolvedCritical.length,
        highCount: unresolvedHigh.length,
        totalIssues: aiIssues.length,
        revisionCyclesRun: revisionHistory.length
      },
      programmaticValidation: {
        status: allDeterministicPassed ? 'PASSED' : 'FAILED',
        checks: deterministicChecks,
        scheduleErrors: scheduleValidation.errors,
        scheduleWarnings: scheduleValidation.warnings,
        budgetErrors: budgetAnalysis.validation.errors,
        budgetWarnings: budgetAnalysis.validation.warnings,
        feasibilityStatus: scheduleValidation.feasibilityStatus
      },
      finalVerification: {
        status: verificationStatus,
        summary: verificationSummary,
        verifiedAt: new Date().toISOString()
      }
    },
    budgetAnalysis,
    scheduleValidation
  };
}
