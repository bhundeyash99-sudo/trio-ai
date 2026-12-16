import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  Layers,
  Plus,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api.js';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import { formatCurrency, formatDateDisplay } from '../utils/formatters.js';
import { getTodayIsoDate } from '../utils/dateHelpers.js';
import { getEventTheme } from '../utils/eventTheme.js';
import './OverviewPage.css';

export function OverviewPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .listEvents()
      .then((res) => {
        if (active) setEvents(res.events || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const today = getTodayIsoDate();
  const totalEvents = events.length;
  const upcomingEvents = events.filter(
    (e) => e.startDate >= today && e.pipelineStatus !== 'failed'
  ).length;
  const completedEvents = events.filter(
    (e) =>
      e.startDate < today ||
      (e.checklistProgress?.total > 0 &&
        e.checklistProgress.completed === e.checklistProgress.total)
  ).length;

  return (
    <div className="trio-overview space-y-6">
      {/* Welcome Banner */}
      <section className="trio-overview-hero rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-100/95 via-violet-100/85 to-sky-100/80 p-6 shadow-[0_4px_20px_rgba(79,70,229,0.08)] dark:border-indigo-500/30 dark:from-indigo-950/60 dark:via-violet-950/50 dark:to-zinc-900 sm:p-7">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="max-w-xl">
            <div className="trio-overview-badge inline-flex items-center gap-1.5 rounded-full border border-indigo-200/90 bg-white/95 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/35 dark:bg-indigo-950/60 dark:text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Three Agents. One Smarter Event.</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome to TRIO AI
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Plan smarter events with three AI agents working together.
            </p>
          </div>

          <Link
            to="/create"
            className="trio-overview-cta inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:from-indigo-500 hover:to-violet-500"
          >
            <Plus className="h-4 w-4" />
            <span>Create Event</span>
          </Link>
        </div>
      </section>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* KPI Metrics */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="trio-overview-kpi trio-overview-kpi--total rounded-xl border border-indigo-200/85 bg-gradient-to-br from-indigo-50/95 via-white to-violet-100/80 p-5 dark:border-indigo-500/30 dark:from-indigo-950/45 dark:via-zinc-900 dark:to-violet-950/35">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">Total Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-400/50 bg-gradient-to-br from-indigo-500 to-violet-600 text-white dark:border-indigo-400/35 dark:from-indigo-500/25 dark:to-violet-500/25 dark:text-indigo-300">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">{totalEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-slate-500">All planned workspaces</p>
        </div>

        <div className="trio-overview-kpi trio-overview-kpi--upcoming rounded-xl border border-sky-200/85 bg-gradient-to-br from-sky-50/95 via-white to-blue-100/80 p-5 dark:border-sky-500/30 dark:from-sky-950/45 dark:via-zinc-900 dark:to-blue-950/35">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">Upcoming Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-sky-400/50 bg-gradient-to-br from-sky-500 to-blue-600 text-white dark:border-sky-400/35 dark:from-sky-500/25 dark:to-blue-500/25 dark:text-sky-300">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">{upcomingEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-slate-500">Scheduled on or after today</p>
        </div>

        <div className="trio-overview-kpi trio-overview-kpi--completed rounded-xl border border-emerald-200/85 bg-gradient-to-br from-emerald-50/95 via-white to-teal-100/80 p-5 dark:border-emerald-500/30 dark:from-emerald-950/45 dark:via-zinc-900 dark:to-teal-950/35">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">Completed Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/50 bg-gradient-to-br from-emerald-500 to-teal-600 text-white dark:border-emerald-400/35 dark:from-emerald-500/25 dark:to-teal-500/25 dark:text-emerald-300">
              <CalendarCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">{completedEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-slate-500">Past dates or checklist complete</p>
        </div>
      </section>

      {/* Recent Event Plans */}
      <section className="space-y-4">
        <div className="trio-overview-section-header flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Event Plans</h2>
          <Link
            to="/events"
            className="trio-overview-viewall inline-flex items-center gap-1 text-xs font-medium text-violet-600 transition-colors hover:underline dark:text-violet-400"
          >
            <span>View all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="trio-overview-recent-wrap">
          {loading ? (
            <div className="trio-overview-loading rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
              Loading event workspaces...
            </div>
          ) : events.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No event plans yet"
              description="Start the 5-step Event Creation Wizard to plan your first event with TRIO AI."
              action={
                <Link
                  to="/create"
                  className="trio-overview-empty-cta inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-500 hover:to-violet-500"
                >
                  <Plus className="h-3.5 w-3.5" /> Create First Event
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {events.slice(0, 4).map((ev) => {
                const cardTheme = getEventTheme(ev.eventType, ev.eventName);
                return (
                  <Link
                    key={ev.id}
                    to={`/events/${ev.id}`}
                    className="trio-overview-event-card group rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-violet-300 dark:border-slate-800/80 dark:bg-[#101727] dark:hover:border-violet-500/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base leading-none" aria-hidden="true">
                            {cardTheme.primaryEmoji}
                          </span>
                          <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-violet-600 dark:text-slate-100 dark:group-hover:text-violet-300">
                            {ev.eventName}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {ev.eventType} · {ev.durationDays} day(s) ·{' '}
                          {formatDateDisplay(ev.startDate)}
                        </p>
                      </div>
                      <StatusBadge
                        status={
                          ev.pipelineStatus === 'running'
                            ? 'running'
                            : ev.pipelineStatus === 'failed'
                              ? 'failed'
                              : ev.verificationStatus || 'UNVERIFIED'
                        }
                      />
                    </div>

                    <div className="trio-overview-event-footer mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                      <span>{ev.guestCount.toLocaleString()} guests</span>
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                        {formatCurrency(ev.totalBudget, ev.currency)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
