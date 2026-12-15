import {
  AUDIT_CATEGORIES,
  CATEGORY_BY_ID,
  CHECK_STATUS,
  classifyGrade
} from '../config/categories.js';

const EXECUTED_STATUSES = new Set([CHECK_STATUS.PASS, CHECK_STATUS.FAIL, CHECK_STATUS.WARNING]);

function round2(val) {
  return Math.round(val * 100) / 100;
}

/**
 * Normalizes a check entry and computes earned vs maximum points strictly from status.
 * NOT_TESTED, BLOCKED, and NOT_APPLICABLE never earn points.
 */
export function normalizeAuditCheck(raw) {
  const category = CATEGORY_BY_ID.has(raw.category) ? raw.category : 'CODE_QUALITY';
  const weight = Math.max(0.1, Number(raw.weight) || 1);
  const status = Object.values(CHECK_STATUS).includes(raw.status)
    ? raw.status
    : CHECK_STATUS.NOT_TESTED;

  let maxPoints = weight;
  let earnedPoints = 0;

  if (status === CHECK_STATUS.NOT_APPLICABLE) {
    maxPoints = 0;
    earnedPoints = 0;
  } else if (status === CHECK_STATUS.PASS) {
    earnedPoints = weight;
  } else if (status === CHECK_STATUS.WARNING) {
    earnedPoints = round2(weight * 0.5);
  } else {
    // FAIL, NOT_TESTED, BLOCKED -> 0 earned
    earnedPoints = 0;
  }

  return {
    id: raw.id || `${category.toLowerCase()}-${raw.testId || 'check'}`,
    testId: raw.testId || 'UNKNOWN-CHECK',
    canonicalKey: raw.canonicalKey || raw.testId || raw.name,
    category,
    name: raw.name || 'Unnamed check',
    description: raw.description || '',
    severity: raw.severity || 'Medium',
    weight,
    status,
    evidence: raw.evidence ?? null,
    earnedPoints,
    maxPoints,
    remediation: raw.remediation || '',
    sourceOrigin: raw.sourceOrigin || 'tool_verified'
  };
}

/**
 * Deduplicates checks sharing the same canonicalKey so duplicate scanner findings
 * never subtract points multiple times. Retains strictest failure status & combined evidence.
 */
export function deduplicateChecks(rawChecks = []) {
  const rank = {
    [CHECK_STATUS.FAIL]: 5,
    [CHECK_STATUS.BLOCKED]: 4,
    [CHECK_STATUS.WARNING]: 3,
    [CHECK_STATUS.NOT_TESTED]: 2,
    [CHECK_STATUS.PASS]: 1,
    [CHECK_STATUS.NOT_APPLICABLE]: 0
  };

  const map = new Map();
  for (const item of rawChecks) {
    const normalized = normalizeAuditCheck(item);
    const dedupeKey = `${normalized.category}::${normalized.canonicalKey}`;
    const prev = map.get(dedupeKey);
    if (!prev) {
      map.set(dedupeKey, normalized);
      continue;
    }

    const chosen = rank[normalized.status] >= rank[prev.status] ? normalized : prev;
    const mergedEvidence = Array.isArray(prev.evidence)
      ? [...prev.evidence, ...(Array.isArray(normalized.evidence) ? normalized.evidence : [normalized.evidence])]
      : prev.evidence && normalized.evidence && prev.evidence !== normalized.evidence
        ? [prev.evidence, normalized.evidence]
        : chosen.evidence;

    map.set(dedupeKey, {
      ...chosen,
      evidence: mergedEvidence
    });
  }

  return [...map.values()];
}

/**
 * Computes transparent 100-point engineering score, coverage %, security alert flag,
 * and category-by-category breakdown.
 * Formula: Category Score = (Earned Points / Applicable Maximum Points) * Category Weight.
 */
export function calculateAuditScore(rawChecks = [], selectedCategoryIds = null) {
  const checks = deduplicateChecks(rawChecks);
  const activeSet = new Set(
    selectedCategoryIds?.length ? selectedCategoryIds : AUDIT_CATEGORIES.map((c) => c.id)
  );

  const byCategory = new Map();
  for (const cat of AUDIT_CATEGORIES) {
    byCategory.set(cat.id, []);
  }
  for (const check of checks) {
    if (byCategory.has(check.category)) {
      byCategory.get(check.category).push(check);
    }
  }

  let totalExecutedChecks = 0;
  let totalApplicableChecks = 0;
  let totalBlockedChecks = 0;
  let totalNotTestedChecks = 0;
  let totalNotApplicableChecks = 0;
  let passedCount = 0;
  let failedCount = 0;
  let warningCount = 0;

  let activeCategoryWeightSum = 0;
  let rawCategoryScoreSum = 0;
  let criticalSecurityAlert = false;
  const criticalVulnerabilities = [];

  const categoryBreakdown = AUDIT_CATEGORIES.map((cat) => {
    const enabled = activeSet.has(cat.id);
    const catChecks = byCategory.get(cat.id) || [];

    if (!enabled) {
      return {
        category: cat.id,
        label: cat.label,
        weight: cat.weight,
        enabled: false,
        score: null,
        maxWeight: cat.weight,
        earnedPoints: 0,
        applicableMaxPoints: 0,
        executedMaxPoints: 0,
        coveragePct: 0,
        insufficientEvidence: true,
        counts: { pass: 0, fail: 0, warning: 0, notTested: 0, blocked: 0, notApplicable: catChecks.length }
      };
    }

    let earned = 0;
    let applicableMax = 0;
    let executedMax = 0;
    let catExecuted = 0;
    let catApplicable = 0;
    const counts = { pass: 0, fail: 0, warning: 0, notTested: 0, blocked: 0, notApplicable: 0 };

    for (const ch of catChecks) {
      if (ch.status === CHECK_STATUS.NOT_APPLICABLE) {
        counts.notApplicable++;
        totalNotApplicableChecks++;
        continue;
      }

      catApplicable++;
      totalApplicableChecks++;
      applicableMax += ch.weight;

      if (EXECUTED_STATUSES.has(ch.status)) {
        catExecuted++;
        totalExecutedChecks++;
        executedMax += ch.weight;
        earned += ch.earnedPoints;

        if (ch.status === CHECK_STATUS.PASS) {
          counts.pass++;
          passedCount++;
        } else if (ch.status === CHECK_STATUS.WARNING) {
          counts.warning++;
          warningCount++;
        } else {
          counts.fail++;
          failedCount++;
          if (ch.severity === 'Critical' && (ch.category === 'SECURITY' || ch.category === 'DATABASE_ENGINEERING')) {
            criticalSecurityAlert = true;
            criticalVulnerabilities.push(ch);
          }
        }
      } else if (ch.status === CHECK_STATUS.BLOCKED) {
        counts.blocked++;
        totalBlockedChecks++;
      } else {
        counts.notTested++;
        totalNotTestedChecks++;
      }
    }

    // Coverage = % of non-NA checks actually executed (never equated with score)
    const coveragePct = catApplicable > 0 ? round2((catExecuted / catApplicable) * 100) : 0;

    // Only categories with at least 1 executed check yield a verified score; otherwise INSUFFICIENT EVIDENCE
    const insufficientEvidence = catExecuted === 0 || applicableMax === 0;
    const categoryScore = insufficientEvidence
      ? null
      : round2((earned / applicableMax) * cat.weight);

    if (!insufficientEvidence) {
      activeCategoryWeightSum += cat.weight;
      rawCategoryScoreSum += categoryScore;
    }

    return {
      category: cat.id,
      label: cat.label,
      weight: cat.weight,
      enabled: true,
      score: categoryScore,
      maxWeight: cat.weight,
      earnedPoints: round2(earned),
      applicableMaxPoints: round2(applicableMax),
      executedMaxPoints: round2(executedMax),
      coveragePct,
      insufficientEvidence,
      counts
    };
  });

  const assessmentCoveragePct =
    totalApplicableChecks > 0
      ? round2((totalExecutedChecks / totalApplicableChecks) * 100)
      : 0;

  let verifiedScore = null;
  if (totalExecutedChecks > 0 && activeCategoryWeightSum > 0) {
    verifiedScore = round2((rawCategoryScoreSum / activeCategoryWeightSum) * 100);
  }

  const grade = classifyGrade(verifiedScore);
  const securityStatus = criticalSecurityAlert
    ? 'CRITICAL_RISK'
    : warningCount > 0 || failedCount > 0
      ? 'ISSUES_DETECTED'
      : totalExecutedChecks === 0
        ? 'INSUFFICIENT_EVIDENCE'
        : 'CLEAN';

  return {
    verifiedScore,
    grade,
    insufficientEvidence: verifiedScore === null,
    assessmentCoveragePct,
    criticalSecurityAlert,
    securityStatus,
    criticalVulnerabilities,
    summaryCounts: {
      totalChecks: checks.length,
      executed: totalExecutedChecks,
      applicable: totalApplicableChecks,
      passed: passedCount,
      failed: failedCount,
      warning: warningCount,
      notTested: totalNotTestedChecks,
      blocked: totalBlockedChecks,
      notApplicable: totalNotApplicableChecks
    },
    categories: categoryBreakdown,
    checks
  };
}

/**
 * Compares two historical audit runs while refusing misleading direct equivalence
 * if the audit mode or enabled categories changed between runs.
 */
export function compareAudits(previousRun, currentRun) {
  if (!previousRun || !currentRun) {
    throw new Error('Both previous and current audit runs are required for comparison.');
  }

  const prevScope =
    previousRun.scopeSignature ||
    `${previousRun.mode}:${[...(previousRun.selectedCategories || [])].sort().join(',')}`;
  const currScope =
    currentRun.scopeSignature ||
    `${currentRun.mode}:${[...(currentRun.selectedCategories || [])].sort().join(',')}`;

  const comparable = prevScope === currScope;
  const comparisonWarning = comparable
    ? null
    : 'Audit mode or selected categories changed between runs; raw overall score delta is not directly equivalent.';

  const prevScore = previousRun.scoreReport?.verifiedScore ?? null;
  const currScore = currentRun.scoreReport?.verifiedScore ?? null;
  const scoreDelta =
    comparable && prevScore !== null && currScore !== null
      ? round2(currScore - prevScore)
      : null;

  const prevCats = new Map(
    (previousRun.scoreReport?.categories || []).map((c) => [c.category, c])
  );
  const categoryDeltas = (currentRun.scoreReport?.categories || []).map((currCat) => {
    const prevCat = prevCats.get(currCat.category);
    const delta =
      prevCat && prevCat.score !== null && currCat.score !== null
        ? round2(currCat.score - prevCat.score)
        : null;
    return {
      category: currCat.category,
      label: currCat.label,
      previousScore: prevCat?.score ?? null,
      currentScore: currCat.score,
      delta
    };
  });

  const prevFailed = new Map(
    (previousRun.scoreReport?.checks || [])
      .filter((c) => c.status === CHECK_STATUS.FAIL || c.status === CHECK_STATUS.WARNING)
      .map((c) => [`${c.category}::${c.canonicalKey || c.testId}`, c])
  );
  const currFailed = new Map(
    (currentRun.scoreReport?.checks || [])
      .filter((c) => c.status === CHECK_STATUS.FAIL || c.status === CHECK_STATUS.WARNING)
      .map((c) => [`${c.category}::${c.canonicalKey || c.testId}`, c])
  );

  const resolvedIssues = [];
  for (const [k, issue] of prevFailed.entries()) {
    if (!currFailed.has(k)) resolvedIssues.push(issue);
  }
  const newIssues = [];
  const remainingIssues = [];
  for (const [k, issue] of currFailed.entries()) {
    if (!prevFailed.has(k)) newIssues.push(issue);
    else remainingIssues.push(issue);
  }

  return {
    previousRunId: previousRun.id,
    currentRunId: currentRun.id,
    comparable,
    comparisonWarning,
    previousScore: prevScore,
    currentScore: currScore,
    scoreDelta,
    previousCoveragePct: previousRun.scoreReport?.assessmentCoveragePct ?? 0,
    currentCoveragePct: currentRun.scoreReport?.assessmentCoveragePct ?? 0,
    categoryDeltas,
    resolvedIssues,
    newIssues,
    remainingIssues
  };
}
