function escapeHtml(raw = '') {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(raw = '') {
  let str = String(raw ?? '');
  // Neutralize CSV/Excel formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildAuditReportDocument(run) {
  const scoreReport = run.scoreReport || {};
  const checks = scoreReport.checks || [];
  const findings = checks.filter((c) => c.status === 'FAIL' || c.status === 'WARNING');
  const criticalVulns = scoreReport.criticalVulnerabilities || [];

  return {
    generatedAt: new Date().toISOString(),
    overview: {
      auditId: run.id,
      targetUrl: run.targetUrl || 'Source Code Only',
      repoUrl: run.repoSource?.repoUrl || run.repoSource?.type || 'N/A',
      mode: run.mode,
      status: run.status,
      createdAt: run.createdAt,
      completedAt: run.completedAt
    },
    technologyStack: run.techStack || [],
    auditScope: {
      mode: run.mode,
      selectedCategories: run.selectedCategories || [],
      scopeSignature: run.scopeSignature
    },
    overallEngineeringScore: scoreReport.verifiedScore,
    grade: scoreReport.grade,
    assessmentCoveragePct: scoreReport.assessmentCoveragePct,
    criticalSecurityAlert: scoreReport.criticalSecurityAlert,
    categoryScores: scoreReport.categories || [],
    securityFindings: checks.filter((c) => c.category === 'SECURITY'),
    performanceFindings: checks.filter((c) => c.category === 'PERFORMANCE'),
    performanceMetrics: run.artifacts?.performanceMetrics || null,
    apiAudit: {
      endpoints: run.endpoints || [],
      checks: checks.filter((c) => c.category === 'API_ENGINEERING')
    },
    databaseAudit: {
      summary: run.artifacts?.databaseSummary || null,
      checks: checks.filter((c) => c.category === 'DATABASE_ENGINEERING')
    },
    loadTestingResults: run.artifacts?.loadTestResult || null,
    codeQualityResults: checks.filter((c) => c.category === 'CODE_QUALITY'),
    accessibilityResults: checks.filter((c) => c.category === 'ACCESSIBILITY_UX'),
    seoResults: checks.filter((c) => c.category === 'SEO_BEST_PRACTICES'),
    testingCoverage: checks.filter((c) => c.category === 'TESTING_QA'),
    criticalVulnerabilities: criticalVulns,
    prioritizedRecommendations: findings
      .filter((f) => f.remediation)
      .sort((a, b) => {
        const order = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
        return (order[a.severity] ?? 9) - (order[b.severity] ?? 9);
      })
      .map((f) => ({
        testId: f.testId,
        category: f.category,
        severity: f.severity,
        remediation: f.remediation
      })),
    aiReview: run.artifacts?.aiReview || null,
    productionReadinessAssessment: scoreReport.criticalSecurityAlert
      ? 'NOT READY — Critical security vulnerabilities require remediation before production.'
      : scoreReport.verifiedScore === null
        ? 'INSUFFICIENT EVIDENCE — Execute applicable checks before certifying production readiness.'
        : scoreReport.verifiedScore >= 80
          ? 'STRONG PRODUCTION READINESS'
          : 'REMEDIATION RECOMMENDED BEFORE PRODUCTION'
  };
}

export function exportAuditAsJson(run) {
  return JSON.stringify(buildAuditReportDocument(run), null, 2);
}

export function exportAuditAsCsv(run) {
  const header = [
    'Test ID',
    'Category',
    'Check Name',
    'Severity',
    'Status',
    'Source Origin',
    'Earned Points',
    'Max Points',
    'Remediation'
  ];
  const rows = [header.map(escapeCsvCell).join(',')];

  for (const ch of run.scoreReport?.checks || []) {
    rows.push(
      [
        ch.testId,
        ch.category,
        ch.name,
        ch.severity,
        ch.status,
        ch.sourceOrigin || 'tool_verified',
        ch.earnedPoints,
        ch.maxPoints,
        ch.remediation || ''
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function exportAuditAsHtml(run) {
  const doc = buildAuditReportDocument(run);
  const scoreDisplay =
    doc.overallEngineeringScore === null ? 'INSUFFICIENT EVIDENCE' : `${doc.overallEngineeringScore} / 100 (${doc.grade})`;

  const categoryRows = doc.categoryScores
    .map(
      (c) => `<tr>
        <td>${escapeHtml(c.label)}</td>
        <td>${c.score === null ? 'N/A' : `${c.score} / ${c.maxWeight}`}</td>
        <td>${c.coveragePct}%</td>
        <td>${c.counts.pass} pass / ${c.counts.fail} fail / ${c.counts.warning} warn / ${c.counts.notTested} not tested</td>
      </tr>`
    )
    .join('');

  const checkRows = (run.scoreReport?.checks || [])
    .map(
      (ch) => `<tr>
        <td><code>${escapeHtml(ch.testId)}</code></td>
        <td>${escapeHtml(ch.category)}</td>
        <td>${escapeHtml(ch.name)}</td>
        <td>${escapeHtml(ch.severity)}</td>
        <td><strong>${escapeHtml(ch.status)}</strong></td>
        <td>${escapeHtml(ch.sourceOrigin || 'tool_verified')}</td>
        <td>${escapeHtml(ch.remediation || '-')}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>TRIO AI Engineering Audit Report — ${escapeHtml(doc.overview.auditId)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    h1, h2 { color: #1e293b; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
    .meta { display: grid; grid-template-columns: repeat(2, minmax(240px, 1fr)); gap: 12px; background: #f8fafc; padding: 16px; border: 1px solid #e2e8f0; border-radius: 8px; }
    .alert { background: #fef2f2; border: 1px solid #ef4444; color: #991b1b; padding: 12px 16px; border-radius: 8px; margin: 16px 0; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <h1>TRIO AI — Universal Website Engineering Audit Report</h1>
  <div class="meta">
    <div><strong>Target URL:</strong> ${escapeHtml(doc.overview.targetUrl)}</div>
    <div><strong>Audit Mode:</strong> ${escapeHtml(doc.overview.mode)}</div>
    <div><strong>Engineering Score:</strong> ${escapeHtml(scoreDisplay)}</div>
    <div><strong>Assessment Coverage:</strong> ${escapeHtml(String(doc.assessmentCoveragePct ?? 0))}%</div>
    <div><strong>Tech Stack:</strong> ${escapeHtml((doc.technologyStack || []).join(', ') || 'None detected')}</div>
    <div><strong>Readiness Verdict:</strong> ${escapeHtml(doc.productionReadinessAssessment)}</div>
  </div>
  ${doc.criticalSecurityAlert ? '<div class="alert">CRITICAL SECURITY ALERT: One or more Critical security/DB vulnerabilities were detected.</div>' : ''}
  <h2>Category Scores</h2>
  <table><thead><tr><th>Category</th><th>Score</th><th>Coverage</th><th>Summary</th></tr></thead><tbody>${categoryRows}</tbody></table>
  <h2>All Verification Checks (${(run.scoreReport?.checks || []).length})</h2>
  <table><thead><tr><th>Test ID</th><th>Category</th><th>Name</th><th>Severity</th><th>Status</th><th>Origin</th><th>Remediation</th></tr></thead><tbody>${checkRows}</tbody></table>
</body>
</html>`;
}
