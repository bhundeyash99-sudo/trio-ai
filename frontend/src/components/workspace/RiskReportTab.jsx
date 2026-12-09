import React from 'react';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function RiskReportTab({ event }) {
  const {
    verification,
    workhorseOutput,
    resolvedIssues = [],
    unresolvedIssues = []
  } = event;

  const checks = verification?.layers?.programmaticValidation?.checks || [];

  return (
    <div className="space-y-6">
      {/* 1. Execution Risks & Mitigations */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Execution Risks & Mitigations
        </h3>
        {(workhorseOutput?.potentialExecutionRisks || []).length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            No execution risks flagged for this plan.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(workhorseOutput?.potentialExecutionRisks || []).map((risk) => (
              <div
                key={risk.riskId}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-200">{risk.riskId}</span>
                  <StatusBadge status={risk.severity} />
                </div>
                <p className="mt-1.5 text-slate-700 dark:text-slate-300">{risk.description}</p>
                <p className="mt-1.5 text-cyan-700 dark:text-cyan-300">
                  <span className="font-semibold">Mitigation:</span> {risk.mitigation}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unresolved vs Resolved Devil's Advocate Issues */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Unresolved Issues ({unresolvedIssues.length})
            </h3>
          </div>
          {unresolvedIssues.length === 0 ? (
            <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-300">
              Zero unresolved issues reported by Devil's Advocate.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {unresolvedIssues.map((issue) => (
                <div
                  key={issue.issueId}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-200">
                      {issue.issueId}: {issue.affectedTask}
                    </span>
                    <StatusBadge status={issue.severity} />
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{issue.issueDescription}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-800 dark:text-slate-300">Reason:</span> {issue.reason}
                  </p>
                  <p className="mt-1 text-cyan-700 dark:text-cyan-300">
                    <span className="font-medium">Suggested Fix:</span>{' '}
                    {issue.suggestedCorrection}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Resolved During Revision Cycles ({resolvedIssues.length})
            </h3>
          </div>
          {resolvedIssues.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No issues required multi-cycle resolution or none have been resolved yet.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {resolvedIssues.map((issue, idx) => (
                <div
                  key={`${issue.issueId}-${idx}`}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-200">
                      {issue.issueId}: {issue.affectedTask}
                    </span>
                    <StatusBadge status="Resolved" />
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{issue.issueDescription}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Deterministic Programmatic Checks */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deterministic Programmatic Checks
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Computed independently in code — never relies solely on AI claims.
            </p>
          </div>
          <StatusBadge status={verification?.verificationStatus || 'UNVERIFIED'} />
        </div>

        <div className="mt-4 space-y-2.5">
          {checks.map((chk) => (
            <div
              key={chk.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
            >
              <div className="flex items-start gap-2.5">
                {chk.passed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-200">
                    [{chk.domain}] {chk.label}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-400">{chk.detail}</div>
                </div>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  chk.passed ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {chk.passed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
