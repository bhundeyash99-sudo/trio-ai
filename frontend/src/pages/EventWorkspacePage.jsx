import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckSquare,
  FileDown,
  FileText,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
  Wallet
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAiConfig } from '../context/AiConfigContext.jsx';
import { useEventTheme } from '../context/EventThemeContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import { OverviewTab } from '../components/workspace/OverviewTab.jsx';
import { ScheduleTab } from '../components/workspace/ScheduleTab.jsx';
import { BudgetTab } from '../components/workspace/BudgetTab.jsx';
import { ChecklistTab } from '../components/workspace/ChecklistTab.jsx';
import { RiskReportTab } from '../components/workspace/RiskReportTab.jsx';
import { PrintableEventReport } from '../components/workspace/PrintableEventReport.jsx';
import { formatDateDisplay } from '../utils/formatters.js';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'risks', label: 'Risk Report', icon: ShieldCheck }
];

export function EventWorkspacePage() {
  const { id } = useParams();
  const { aiStatus, openSetupModal } = useAiConfig();
  const { activeTheme, applyEventTheme, resetEventTheme } = useEventTheme();
  const [event, setEvent] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectingSchedule, setSelectingSchedule] = useState(false);
  const [planApproved, setPlanApproved] = useState(false);
  const [revising, setRevising] = useState(false);

  const loadEvent = async (signal) => {
    try {
      const res = await api.getEvent(id, { signal, bypassCache: true });
      if (signal?.aborted) return;
      setEvent(res.event);
      setError('');
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setError(err.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadEvent(controller.signal);
    return () => {
      controller.abort();
      resetEventTheme();
    };
  }, [id, resetEventTheme]);

  useEffect(() => {
    if (event?.input) {
      applyEventTheme(event.input.eventType, event.input.eventName);
    }
  }, [event?.input?.eventType, event?.input?.eventName, applyEventTheme]);

  // Non-overlapping polling with exponential backoff while agents are running
  useEffect(() => {
    if (!event || event.pipelineStatus !== 'running') return undefined;

    const controller = new AbortController();
    let timeoutId = null;
    let failureCount = 0;
    const BASE_POLL_MS = 2500;
    const MAX_CONSECUTIVE_FAILURES = 5;

    const scheduleNext = (delayMs) => {
      if (controller.signal.aborted) return;
      timeoutId = setTimeout(pollOnce, delayMs);
    };

    const pollOnce = async () => {
      if (controller.signal.aborted) return;
      try {
        const agentData = await api.getEventAgents(id, {
          signal: controller.signal,
          bypassCache: true
        });
        if (controller.signal.aborted) return;

        failureCount = 0;
        setError('');
        setEvent((prev) => (prev ? { ...prev, ...agentData } : prev));

        if (agentData.pipelineStatus !== 'running') {
          const full = await api.getEvent(id, {
            signal: controller.signal,
            bypassCache: true
          });
          if (!controller.signal.aborted) {
            setEvent(full.event);
          }
          return;
        }

        scheduleNext(BASE_POLL_MS);
      } catch (err) {
        if (err.name === 'AbortError' || controller.signal.aborted) return;

        failureCount += 1;
        if (failureCount >= MAX_CONSECUTIVE_FAILURES) {
          setError(
            `${err.message} (Live updates paused after repeated errors; refresh to retry.)`
          );
          return;
        }

        const backoffMs =
          err.status === 429 && err.retryAfterSeconds
            ? Math.min(30000, err.retryAfterSeconds * 1000)
            : Math.min(30000, BASE_POLL_MS * 2 ** failureCount);

        setError(`${err.message} Retrying in ${Math.round(backoffMs / 1000)}s...`);
        scheduleNext(backoffMs);
      }
    };

    scheduleNext(BASE_POLL_MS);

    return () => {
      controller.abort();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [id, event?.pipelineStatus]);

  const handleSelectSchedule = async (option) => {
    try {
      setSelectingSchedule(true);
      setError('');
      const res = await api.selectSchedule(id, option);
      setEvent(res.event);
      return res.event;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setSelectingSchedule(false);
    }
  };

  const handleApprovePlan = async () => {
    const activeOption = event?.selectedScheduleOption || 'OPTION_A';
    const updated = await handleSelectSchedule(activeOption);
    if (updated) {
      setPlanApproved(true);
    }
  };

  const handleRevise = async (payload) => {
    try {
      setRevising(true);
      setError('');
      setPlanApproved(false);
      await api.reviseEvent(id, payload);
      await loadEvent();
    } catch (err) {
      setError(err.message);
    } finally {
      setRevising(false);
    }
  };

  const handleChecklistAction = async (payload) => {
    try {
      setError('');
      const res = await api.updateChecklist(id, payload);
      setEvent((prev) => (prev ? { ...prev, checklist: res.checklist } : prev));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportPdf = () => {
    if (!event) return;
    const prevTitle = document.title;
    document.title = `${event.input.eventName} - TRIO AI Report`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
        Loading event workspace...
      </div>
    );
  }

  if (!event) {
    return (
      <div className="space-y-4">
        <ErrorBanner title="Event unavailable" message={error || 'Event not found.'} />
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to My Events
        </Link>
      </div>
    );
  }

  return (
    <>
      {/* Interactive Dashboard Workspace (Hidden during PDF export) */}
      <div className="no-print space-y-6">
        {/* Workspace Header */}
        <div
          className="flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:p-6"
          style={{
            background: activeTheme.headerGradient,
            borderColor: activeTheme.softBorder
          }}
        >
          <div className="space-y-1.5">
            <Link
              to="/events"
              className="inline-flex items-center gap-1 text-xs text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Events
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
                {event.input.eventName}
              </h1>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: activeTheme.softBg,
                  borderColor: activeTheme.softBorder,
                  color: activeTheme.accentText
                }}
              >
                <span aria-hidden="true">{activeTheme.primaryEmoji}</span>
                <span>{event.input.eventType}</span>
              </span>
              <StatusBadge
                status={
                  event.pipelineStatus === 'running'
                    ? 'running'
                    : event.pipelineStatus === 'failed'
                      ? 'failed'
                      : event.verification?.verificationStatus || 'UNVERIFIED'
                }
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span>{formatDateDisplay(event.input.startDate)}</span>
              <span>·</span>
              <span>{event.input.durationDays} day(s)</span>
              <span>·</span>
              <span>{event.input.guestCount.toLocaleString()} guests</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline" aria-hidden="true">
                {activeTheme.emojis.join(' ')}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {event.pipelineStatus === 'completed' && event.scheduleOptions && (
              <button
                type="button"
                disabled={selectingSchedule}
                onClick={handleApprovePlan}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>
                  {selectingSchedule
                    ? 'Approving...'
                    : planApproved
                      ? 'Plan Approved'
                      : 'Approve Plan'}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={revising || event.pipelineStatus === 'running' || !aiStatus.configured}
              onClick={() => {
                if (!aiStatus.configured) {
                  openSetupModal();
                  return;
                }
                handleRevise({
                  instructions:
                    'Re-audit schedule, breaks, and budget for smoother execution and zero critical issues.'
                });
              }}
              title={!aiStatus.configured ? 'Connect Gemini API key to re-run revision' : undefined}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:border-violet-400 disabled:opacity-45 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200 dark:hover:border-violet-500/50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${revising ? 'animate-spin' : ''}`} />
              <span>Re-run Revision</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:border-cyan-500/50 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

        {event.pipelineStatus === 'failed' && event.error && (
          <ErrorBanner
            title={`Multi-Agent Pipeline Failed (${event.error.code || 'ERROR'})`}
            message={event.error.message}
          />
        )}

        {event.pipelineStatus === 'running' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-xs text-violet-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
            <div className="flex items-center gap-3">
              <RefreshCw className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-300" />
              <span>
                TRIO AI agents are running (Mastermind: {event.agentStatuses?.mastermind || 'Waiting'} · Workhorse: {event.agentStatuses?.workhorse || 'Waiting'} · Devil's Advocate: {event.agentStatuses?.devilsAdvocate || 'Waiting'}).
              </span>
            </div>
            <Link
              to={`/logs?eventId=${id}`}
              className="inline-flex items-center gap-1 font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>View Logs →</span>
            </Link>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0b111d]">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-600/20 dark:text-violet-200'
                    : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-violet-600 dark:text-violet-300' : ''}`} />
                <span>{tab.label}</span>
                {tab.id === 'risks' && event.unresolvedIssues?.length > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                    {event.unresolvedIssues.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Tab Content */}
        {activeTab === 'overview' && <OverviewTab event={event} />}
        {activeTab === 'schedule' && (
          <ScheduleTab
            event={event}
            onSelectSchedule={handleSelectSchedule}
            onReviseRestrictions={handleRevise}
            onOpenChecklist={() => setActiveTab('checklist')}
            selectingSchedule={selectingSchedule}
            planApproved={planApproved}
            onApprovePlan={handleApprovePlan}
          />
        )}
        {activeTab === 'budget' && (
          <BudgetTab
            event={event}
            onReviseBudget={handleRevise}
            revising={revising}
          />
        )}
        {activeTab === 'checklist' && (
          <ChecklistTab
            checklist={event.checklist || []}
            onChecklistAction={handleChecklistAction}
          />
        )}
        {activeTab === 'risks' && <RiskReportTab event={event} />}
      </div>

      {/* Dedicated Full Multi-Section Print/PDF Document */}
      <PrintableEventReport event={event} />
    </>
  );
}
