import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, XCircle } from 'lucide-react';
import { auditApi, getStoredAuditSession, saveAuditSession } from '../../services/auditApi.js';
import { AuditAuthBanner, AuditAuthGate } from '../../components/audit/AuditAuthGate.jsx';
import {
  AuditApiDbTab,
  AuditCodeQualityTab,
  AuditPerfLoadTab,
  AuditReportExportTab,
  AuditSecurityTab,
  PrintableAuditReport,
  ScoreOverviewTab
} from '../../components/audit/AuditReportTabs.jsx';

const TABS = [
  { id: 'score', label: 'Engineering Score' },
  { id: 'security', label: 'Security Center' },
  { id: 'performance', label: 'Performance & Load' },
  { id: 'api-db', label: 'API & Database' },
  { id: 'code-a11y', label: 'Code, A11y, SEO & AI' },
  { id: 'export', label: 'Report & Export' }
];

export function AuditWorkspacePage() {
  const { id } = useParams();
  const [session, setSession] = useState(() => getStoredAuditSession());
  const [run, setRun] = useState(null);
  const [activeTab, setActiveTab] = useState('score');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session?.token) return undefined;
    const controller = new AbortController();
    let timer = null;

    const loadOnce = async () => {
      try {
        const res = await auditApi.getAudit(id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setRun(res.run);
        setLoading(false);
        if (res.run.status === 'queued' || res.run.status === 'running') {
          timer = setTimeout(loadOnce, 1800);
        }
      } catch (err) {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        if (err.status === 401) {
          saveAuditSession(null);
          setSession(null);
          return;
        }
        setError(err.message);
        setLoading(false);
      }
    };

    loadOnce();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [id, session?.token]);

  const handleCancel = async () => {
    try {
      await auditApi.cancelAudit(id);
      const updated = await auditApi.getAudit(id);
      setRun(updated.run);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExport = async (format) => {
    try {
      const content = await auditApi.exportAuditText(id, format);
      const mime =
        format === 'csv'
          ? 'text/csv;charset=utf-8'
          : format === 'html'
            ? 'text/html;charset=utf-8'
            : 'application/json;charset=utf-8';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trio-audit-${id}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!session?.token) {
    return <AuditAuthGate onAuthenticated={setSession} />;
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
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
              {run?.projectName || 'Engineering Audit Report'}
            </h1>
            <p className="text-xs text-slate-500">
              {run?.mode} {run?.targetUrl ? `· ${run.targetUrl}` : ''}
            </p>
          </div>
        </div>

        {(run?.status === 'queued' || run?.status === 'running') && (
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancel Audit</span>
          </button>
        )}
      </div>

      <AuditAuthBanner session={session} onSessionChange={setSession} />

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading && !run ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#101727]">
          <Loader2 className="h-4 w-4 animate-spin text-violet-600" aria-hidden="true" />
          <span>Loading audit telemetry...</span>
        </div>
      ) : run ? (
        <>
          {/* Live Audit Progress Panel */}
          {(run.status === 'queued' || run.status === 'running') && (
            <div role="status" aria-live="polite" className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs dark:border-violet-500/30 dark:bg-violet-500/10">
              <div className="flex items-center justify-between font-semibold text-violet-900 dark:text-violet-200">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Live Phase: {run.progress?.currentPhase || 'Running...'}
                </span>
                <span>
                  {run.progress?.phasesCompleted || 0} / {run.progress?.totalPhases || 1} phases
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-700 dark:text-slate-300">
                <span>Completed Checks: {run.progress?.testsCompleted || 0}</span>
                <span>Passed: {run.progress?.passed || 0}</span>
                <span>Failed: {run.progress?.failed || 0}</span>
                <span>Blocked: {run.progress?.blocked || 0}</span>
                <span>Not Tested: {run.progress?.notTested || 0}</span>
              </div>
            </div>
          )}

          {/* Workspace Tabs */}
          <div
            role="tablist"
            aria-label="Engineering audit report sections"
            className="no-print flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0b111d]"
          >
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  id={`audit-tab-${t.id}`}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  aria-controls={`audit-panel-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={`shrink-0 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-600/20 dark:text-violet-200'
                      : 'border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div id={`audit-panel-${activeTab}`} role="tabpanel" aria-labelledby={`audit-tab-${activeTab}`} className="no-print">
            {activeTab === 'score' && <ScoreOverviewTab run={run} />}
            {activeTab === 'security' && <AuditSecurityTab run={run} />}
            {activeTab === 'performance' && <AuditPerfLoadTab run={run} />}
            {activeTab === 'api-db' && <AuditApiDbTab run={run} />}
            {activeTab === 'code-a11y' && <AuditCodeQualityTab run={run} />}
            {activeTab === 'export' && <AuditReportExportTab run={run} onExport={handleExport} />}
          </div>

          <PrintableAuditReport run={run} />
        </>
      ) : null}
    </div>
  );
}
