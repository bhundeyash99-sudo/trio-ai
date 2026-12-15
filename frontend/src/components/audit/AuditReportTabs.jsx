import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Gauge,
  Network,
  Printer,
  ShieldAlert,
  Wrench
} from 'lucide-react';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';

const STATUS_BADGE_MAP = {
  PASS: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  FAIL: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  WARNING: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  NOT_TESTED: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  NOT_APPLICABLE: 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-400',
  BLOCKED: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
};

function CheckList({ checks = [], emptyText = 'No checks executed for this category.' }) {
  const [expandedId, setExpandedId] = useState(null);
  if (checks.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#101727]">
        {emptyText}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {checks.map((ch) => {
        const expanded = expandedId === ch.id;
        return (
          <div
            key={ch.id}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-500">{ch.testId}</span>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ch.name}</h4>
                </div>
                {ch.description && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{ch.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">
                  {ch.earnedPoints}/{ch.maxPoints} pts · {ch.severity}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${STATUS_BADGE_MAP[ch.status] || STATUS_BADGE_MAP.NOT_TESTED}`}>
                  {ch.status}
                </span>
              </div>
            </div>

            {ch.remediation && ch.status !== 'PASS' && (
              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                <strong>Remediation:</strong> {ch.remediation}
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>Origin: {ch.sourceOrigin || 'tool_verified'}</span>
              {ch.evidence && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : ch.id)}
                  className="font-medium text-violet-600 hover:underline dark:text-violet-400"
                >
                  {expanded ? 'Hide Evidence' : 'Inspect Evidence'}
                </button>
              )}
            </div>

            {expanded && (
              <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-200">
                {typeof ch.evidence === 'string' ? ch.evidence : JSON.stringify(ch.evidence, null, 2)}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ScoreOverviewTab({ run }) {
  const { isDark } = useThemeMode();
  const report = run.scoreReport || {};
  const categories = (report.categories || []).filter((c) => c.enabled);
  const chartData = categories.map((c) => ({
    name: c.label.replace(' and ', ' & ').slice(0, 22),
    scorePct: c.score === null ? 0 : Math.round((c.score / c.maxWeight) * 100),
    coveragePct: c.coveragePct
  }));

  return (
    <div className="space-y-6">
      {report.criticalSecurityAlert && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <div>
            <div className="font-semibold">CRITICAL SECURITY STATUS TRIGGERED</div>
            <div className="mt-0.5">
              One or more Critical security or database vulnerabilities failed verification. Resolve before production deployment regardless of numeric score.
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
          <div className="text-xs text-slate-500">Verified Engineering Score</div>
          <div className="mt-1 text-2xl font-bold text-violet-700 dark:text-violet-300">
            {report.verifiedScore === null ? 'INSUFFICIENT EVIDENCE' : `${report.verifiedScore} / 100`}
          </div>
          <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">Grade: {report.grade}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
          <div className="text-xs text-slate-500">Assessment Coverage</div>
          <div className="mt-1 text-2xl font-bold text-cyan-700 dark:text-cyan-300">
            {report.assessmentCoveragePct ?? 0}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {report.summaryCounts?.executed || 0} of {report.summaryCounts?.applicable || 0} applicable checks verified
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
          <div className="text-xs text-slate-500">Findings Summary</div>
          <div className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="text-emerald-600">{report.summaryCounts?.passed || 0} Pass</span>
            <span className="text-amber-600">{report.summaryCounts?.warning || 0} Warn</span>
            <span className="text-rose-600">{report.summaryCounts?.failed || 0} Fail</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {report.summaryCounts?.notTested || 0} not tested · {report.summaryCounts?.blocked || 0} blocked
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
          <div className="text-xs text-slate-500">Detected Tech Stack</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(run.techStack || []).length === 0 ? (
              <span className="text-xs text-slate-500">None fingerprinted</span>
            ) : (
              run.techStack.map((t) => (
                <span key={t} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-300">
                  {t}
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Category Score vs. Coverage (%)</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                <XAxis type="number" domain={[0, 100]} hide />
                <YAxis type="category" dataKey="name" width={145} tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="scorePct" name="Score %" fill="#7c3aed" radius={[0, 4, 4, 0]} />
                <Bar dataKey="coveragePct" name="Coverage %" fill="#06b6d4" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Weighted Category Breakdown</h3>
          <div className="mt-3 space-y-2.5 text-xs">
            {categories.map((c) => (
              <div key={c.category} className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800/70">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{c.label}</div>
                  <div className="text-[11px] text-slate-500">Coverage: {c.coveragePct}%</div>
                </div>
                <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {c.score === null ? 'INSUFFICIENT' : `${c.score} / ${c.maxWeight}`}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuditSecurityTab({ run }) {
  const secChecks = (run.scoreReport?.checks || []).filter((c) => c.category === 'SECURITY');
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
        <span>Security Center (OWASP ASVS 5.0 Checks)</span>
      </div>
      <CheckList checks={secChecks} />
    </div>
  );
}

export function AuditPerfLoadTab({ run }) {
  const perfChecks = (run.scoreReport?.checks || []).filter((c) => c.category === 'PERFORMANCE');
  const loadChecks = (run.scoreReport?.checks || []).filter((c) => c.category === 'RELIABILITY_LOAD');
  const loadRes = run.artifacts?.loadTestResult;

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Gauge className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
          <span>Performance & Bundle Diagnostics</span>
        </div>
        <CheckList checks={perfChecks} />
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>Reliability & Load Testing Center</span>
        </div>

        {loadRes && !loadRes.blocked && (
          <div className="mb-4 grid gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-[11px] text-slate-500">Requests/sec</div>
              <div className="mt-1 text-lg font-bold text-violet-700 dark:text-violet-300">{loadRes.requestsPerSecond}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-[11px] text-slate-500">Avg Latency</div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">{loadRes.avgLatencyMs} ms</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-[11px] text-slate-500">p95 Latency</div>
              <div className="mt-1 text-lg font-bold text-cyan-700 dark:text-cyan-300">{loadRes.p95Ms} ms</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-[11px] text-slate-500">p99 Latency</div>
              <div className="mt-1 text-lg font-bold text-amber-700 dark:text-amber-300">{loadRes.p99Ms} ms</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-[11px] text-slate-500">Error Rate</div>
              <div className="mt-1 text-lg font-bold text-rose-600 dark:text-rose-400">{loadRes.errorRatePct}%</div>
            </div>
          </div>
        )}

        <CheckList checks={loadChecks} />
      </div>
    </div>
  );
}

export function AuditApiDbTab({ run }) {
  const apiChecks = (run.scoreReport?.checks || []).filter((c) => c.category === 'API_ENGINEERING');
  const dbChecks = (run.scoreReport?.checks || []).filter((c) => c.category === 'DATABASE_ENGINEERING');
  const endpoints = run.endpoints || [];

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Network className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>API Center — Discovered Endpoints ({endpoints.length})</span>
        </div>

        {endpoints.length > 0 && (
          <div className="mb-4 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#101727]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Method</th>
                  <th className="px-3.5 py-2.5">Path</th>
                  <th className="px-3.5 py-2.5">Framework</th>
                  <th className="px-3.5 py-2.5">Auth</th>
                  <th className="px-3.5 py-2.5">Validation</th>
                  <th className="px-3.5 py-2.5">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {endpoints.slice(0, 50).map((ep, i) => (
                  <tr key={`${ep.method}-${ep.path}-${i}`}>
                    <td className="px-3.5 py-2 font-mono font-semibold text-violet-700 dark:text-violet-300">{ep.method}</td>
                    <td className="px-3.5 py-2 font-mono text-slate-800 dark:text-slate-200">{ep.path}</td>
                    <td className="px-3.5 py-2 text-slate-600 dark:text-slate-400">{ep.framework}</td>
                    <td className="px-3.5 py-2">{ep.authRequired ? 'Detected' : 'Not detected'}</td>
                    <td className="px-3.5 py-2">{ep.validationPresent ? 'Detected' : ep.validationPresent === false ? 'Not detected' : 'N/A'}</td>
                    <td className="px-3.5 py-2">{ep.latencyMs !== null ? `${ep.latencyMs} ms` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <CheckList checks={apiChecks} />
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Database Engineering Audit</span>
        </div>
        <CheckList checks={dbChecks} />
      </div>
    </div>
  );
}

export function AuditCodeQualityTab({ run }) {
  const checks = (run.scoreReport?.checks || []).filter((c) =>
    ['CODE_QUALITY', 'TESTING_QA', 'ACCESSIBILITY_UX', 'SEO_BEST_PRACTICES'].includes(c.category)
  );
  const ai = run.artifacts?.aiReview;

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Wrench className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <span>Code Quality, Testing, Accessibility & SEO Checks</span>
        </div>
        <CheckList checks={checks} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101727]">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Bot className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
          <span>AI-Powered Code Review Layer (Separated from Tool-Verified Score)</span>
        </div>

        {!ai || !ai.enabled ? (
          <p className="mt-2 text-xs text-slate-500">
            {ai?.reason || 'AI review was skipped or not executed for this audit.'}
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-200">
              <div className="font-semibold">Verdict: {ai.productionReadinessVerdict}</div>
              <p className="mt-1 leading-relaxed">{ai.executiveSummary}</p>
            </div>

            {(ai.findings || []).map((f, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-violet-700 dark:text-violet-300">
                    {f.sourceFile} ({f.lineLocation})
                  </span>
                  <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                    {f.origin} · {f.confidence} confidence · {f.severity}
                  </span>
                </div>
                <p className="mt-1.5 text-slate-700 dark:text-slate-300">{f.explanation}</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  <strong>Recommended Fix:</strong> {f.recommendedFix}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditReportExportTab({ run, onExport }) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#101727]">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <FileText className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <span>Export Full Engineering Audit Report</span>
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-400">
        Download machine-readable or printable reports containing executive readiness verdicts, category breakdown, discovered API endpoints, and prioritized remediations.
      </p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export PDF (Print)</span>
        </button>
        <button
          type="button"
          onClick={() => onExport('json')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download JSON</span>
        </button>
        <button
          type="button"
          onClick={() => onExport('csv')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
        <button
          type="button"
          onClick={() => onExport('html')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download HTML</span>
        </button>
      </div>
    </div>
  );
}

export function PrintableAuditReport({ run }) {
  if (!run) return null;
  const report = run.scoreReport || {};
  const categories = (report.categories || []).filter((c) => c.enabled);
  const checks = report.checks || [];
  const endpoints = run.endpoints || [];

  return (
    <div className="print-only hidden bg-white text-slate-900">
      <header className="mb-5 border-b-2 border-slate-800 pb-3">
        <p className="text-[9pt] font-semibold uppercase text-slate-500">
          TRIO AI — Universal Website Engineering Audit Report
        </p>
        <h1 className="text-[18pt] font-bold text-slate-900">{run.projectName || run.id}</h1>
        <p className="text-[10pt] text-slate-700">
          Mode: {run.mode} · Target: {run.targetUrl || 'Source Code Archive'} · Stack:{' '}
          {(run.techStack || []).join(', ') || 'None detected'}
        </p>
        <p className="mt-1 text-[10.5pt] font-semibold">
          Score: {report.verifiedScore === null ? 'INSUFFICIENT EVIDENCE' : `${report.verifiedScore} / 100 (${report.grade})`} · Coverage: {report.assessmentCoveragePct ?? 0}%
        </p>
      </header>

      <section className="mb-5">
        <h2 className="print-heading border-b border-slate-300 pb-1 text-[12pt] font-bold">1. Category Breakdown</h2>
        <table className="mt-2 w-full border-collapse text-[9.5pt]">
          <thead>
            <tr className="border-b border-slate-300 bg-slate-100 text-left">
              <th className="p-1.5">Category</th>
              <th className="p-1.5">Score</th>
              <th className="p-1.5">Coverage</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.category} className="border-b border-slate-200">
                <td className="p-1.5">{c.label}</td>
                <td className="p-1.5">{c.score === null ? 'INSUFFICIENT EVIDENCE' : `${c.score} / ${c.maxWeight}`}</td>
                <td className="p-1.5">{c.coveragePct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {endpoints.length > 0 && (
        <section className="mb-5">
          <h2 className="print-heading border-b border-slate-300 pb-1 text-[12pt] font-bold">
            2. Discovered API Endpoints ({endpoints.length})
          </h2>
          <table className="mt-2 w-full border-collapse text-[9pt]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100 text-left">
                <th className="p-1.5">Method</th>
                <th className="p-1.5">Path</th>
                <th className="p-1.5">Framework</th>
              </tr>
            </thead>
            <tbody>
              {endpoints.slice(0, 40).map((ep, i) => (
                <tr key={i} className="border-b border-slate-200">
                  <td className="p-1.5 font-mono">{ep.method}</td>
                  <td className="p-1.5 font-mono">{ep.path}</td>
                  <td className="p-1.5">{ep.framework}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2 className="print-heading border-b border-slate-300 pb-1 text-[12pt] font-bold">
          3. Engineering Verification Checks ({checks.length})
        </h2>
        <table className="mt-2 w-full border-collapse text-[9pt]">
          <thead>
            <tr className="border-b border-slate-300 bg-slate-100 text-left">
              <th className="p-1.5">ID</th>
              <th className="p-1.5">Check</th>
              <th className="p-1.5">Status</th>
              <th className="p-1.5">Remediation</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((ch) => (
              <tr key={ch.id} className="print-avoid-break border-b border-slate-200">
                <td className="p-1.5 font-mono">{ch.testId}</td>
                <td className="p-1.5">{ch.name}</td>
                <td className="p-1.5 font-semibold">{ch.status}</td>
                <td className="p-1.5">{ch.remediation || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
