import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, GitCompare } from 'lucide-react';
import { auditApi, getStoredAuditSession } from '../../services/auditApi.js';
import { AuditAuthBanner, AuditAuthGate } from '../../components/audit/AuditAuthGate.jsx';

export function AuditComparePage() {
  const [session, setSession] = useState(() => getStoredAuditSession());
  const [audits, setAudits] = useState([]);
  const [prevId, setPrevId] = useState('');
  const [currId, setCurrId] = useState('');
  const [comparison, setComparison] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session?.token) return;
    auditApi
      .listAudits()
      .then((res) => {
        const completed = (res.audits || []).filter((a) => a.status === 'completed');
        setAudits(completed);
        if (completed.length >= 2) {
          setPrevId(completed[1].id);
          setCurrId(completed[0].id);
        }
      })
      .catch((err) => setError(err.message));
  }, [session?.token]);

  const handleCompare = async (e) => {
    e.preventDefault();
    if (!prevId || !currId) return;
    setError('');
    try {
      const res = await auditApi.compareAudits(prevId, currId);
      setComparison(res.comparison);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!session?.token) {
    return <AuditAuthGate onAuthenticated={setSession} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to="/audits"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-300"
          aria-label="Back to audits dashboard"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Before & After Engineering Comparison
          </h1>
          <p className="text-xs text-slate-500">
            Track score deltas, resolved vulnerabilities, and newly detected regressions across audit runs.
          </p>
        </div>
      </div>

      <AuditAuthBanner session={session} onSessionChange={setSession} />

      <form
        onSubmit={handleCompare}
        className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101727] sm:grid-cols-3"
      >
        <div>
          <label htmlFor="compare-prev-run" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Baseline (Before) Run
          </label>
          <select
            id="compare-prev-run"
            value={prevId}
            onChange={(e) => setPrevId(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-[#0b111d]"
          >
            <option value="">Select run...</option>
            {audits.map((a) => (
              <option key={a.id} value={a.id}>
                {a.projectName} · {a.verifiedScore ?? 'N/A'} pts ({a.mode})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="compare-curr-run" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Target (After) Run
          </label>
          <select
            id="compare-curr-run"
            value={currId}
            onChange={(e) => setCurrId(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-[#0b111d]"
          >
            <option value="">Select run...</option>
            {audits.map((a) => (
              <option key={a.id} value={a.id}>
                {a.projectName} · {a.verifiedScore ?? 'N/A'} pts ({a.mode})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={!prevId || !currId}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-45"
          >
            <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compare Runs</span>
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      {comparison && (
        <div className="space-y-5">
          {!comparison.comparable && comparison.comparisonWarning && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{comparison.comparisonWarning}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-xs text-slate-500">Previous Score</div>
              <div className="mt-1 text-xl font-bold">{comparison.previousScore ?? 'N/A'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-xs text-slate-500">Current Score</div>
              <div className="mt-1 text-xl font-bold text-violet-700 dark:text-violet-300">
                {comparison.currentScore ?? 'N/A'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-xs text-slate-500">Score Delta</div>
              <div className="mt-1 text-xl font-bold">
                {comparison.scoreDelta === null
                  ? 'Not Equivalent'
                  : `${comparison.scoreDelta >= 0 ? '+' : ''}${comparison.scoreDelta}`}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <div className="text-xs text-slate-500">Resolved / New Issues</div>
              <div className="mt-1 text-sm font-semibold">
                <span className="text-emerald-600">{comparison.resolvedIssues.length} resolved</span> ·{' '}
                <span className="text-rose-600">{comparison.newIssues.length} new</span>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <h2 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                Resolved Issues ({comparison.resolvedIssues.length})
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {comparison.resolvedIssues.map((i, idx) => (
                  <li key={idx}>• [{i.testId}] {i.name}</li>
                ))}
                {comparison.resolvedIssues.length === 0 && <li className="text-slate-500">None yet.</li>}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
              <h2 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                Newly Discovered Issues ({comparison.newIssues.length})
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {comparison.newIssues.map((i, idx) => (
                  <li key={idx}>• [{i.testId}] {i.name}</li>
                ))}
                {comparison.newIssues.length === 0 && <li className="text-slate-500">No new regressions.</li>}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
