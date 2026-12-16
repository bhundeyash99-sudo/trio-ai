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
      <section className="trio-overview-hero rounded-2xl border border-[#367889]/45 bg-[#092D3B] p-6 shadow-[0_10px_28px_-10px_rgba(9,45,59,0.32)] sm:p-7">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="max-w-xl">
            <div className="trio-overview-badge inline-flex items-center gap-1.5 rounded-full border border-[#F5D45E]/45 bg-[#123F50]/85 px-3 py-1 text-xs font-medium text-[#FFF1D6]">
              <Sparkles className="h-3.5 w-3.5 text-[#F5D45E]" />
              <span>Three Agents. One Smarter Event.</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white">
              Welcome to TRIO AI
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#FFF1D6]/90">
              Plan smarter events with three AI agents working together.
            </p>
          </div>

          <Link
            to="/create"
            className="trio-overview-cta inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#123F50] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#092D3B]"
          >
            <Plus className="h-4 w-4" />
            <span>Create Event</span>
          </Link>
        </div>
      </section>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* KPI Metrics */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="trio-overview-kpi trio-overview-kpi--total rounded-xl border border-[#367889]/25 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-[#123F50] dark:text-[#FFF1D6]/80">Total Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-[#367889]/40 bg-[#123F50] text-white dark:border-[#367889]/60 dark:bg-[#367889] dark:text-white">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-[#092D3B] dark:text-[#FFF1D6]">{totalEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-[#367889] dark:text-[#FFF1D6]/70">All planned workspaces</p>
        </div>

        <div className="trio-overview-kpi trio-overview-kpi--upcoming rounded-xl border border-[#367889]/25 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-[#123F50] dark:text-[#FFF1D6]/80">Upcoming Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-[#092D3B]/15 bg-[#F5D45E] text-[#092D3B] dark:border-[#F5D45E]/45 dark:bg-[#F5D45E]/20 dark:text-[#F5D45E]">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-[#092D3B] dark:text-[#FFF1D6]">{upcomingEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-[#367889] dark:text-[#FFF1D6]/70">Scheduled on or after today</p>
        </div>

        <div className="trio-overview-kpi trio-overview-kpi--completed rounded-xl border border-[#367889]/25 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
          <div className="flex items-center justify-between">
            <span className="trio-overview-kpi-label text-xs font-medium text-[#123F50] dark:text-[#FFF1D6]/80">Completed Events</span>
            <span className="trio-overview-kpi-icon flex h-8 w-8 items-center justify-center rounded-lg border border-[#092D3B]/15 bg-[#F18B72] text-[#092D3B] dark:border-[#F18B72]/45 dark:bg-[#F18B72]/20 dark:text-[#F18B72]">
              <CalendarCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="trio-overview-kpi-value mt-3 text-2xl font-semibold text-[#092D3B] dark:text-[#FFF1D6]">{completedEvents}</div>
          <p className="trio-overview-kpi-sub mt-1 text-xs text-[#367889] dark:text-[#FFF1D6]/70">Past dates or checklist complete</p>
        </div>
      </section>

      {/* Recent Event Plans */}
      <section className="space-y-4">
        <div className="trio-overview-section-header flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Recent Event Plans</h2>
          <Link
            to="/events"
            className="trio-overview-viewall inline-flex items-center gap-1 text-xs font-medium text-[#123F50] transition-colors hover:underline dark:text-[#F5D45E]"
          >
            <span>View all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="trio-overview-recent-wrap">
          {loading ? (
            <div className="trio-overview-loading rounded-xl border border-[#367889]/30 bg-white p-8 text-center text-xs text-[#123F50] dark:border-[#367889]/40 dark:bg-[#123F50] dark:text-[#FFF1D6]/80">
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
                  className="trio-overview-empty-cta inline-flex items-center gap-2 rounded-lg bg-[#123F50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092D3B]"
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
                    className="trio-overview-event-card group rounded-xl border border-[#367889]/30 bg-white p-5 transition-colors hover:border-[#367889] dark:border-[#367889]/40 dark:bg-[#123F50] dark:hover:border-[#F5D45E]/60"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base leading-none" aria-hidden="true">
                            {cardTheme.primaryEmoji}
                          </span>
                          <h3 className="truncate text-sm font-semibold text-[#092D3B] group-hover:text-[#367889] dark:text-[#FFF1D6] dark:group-hover:text-[#F5D45E]">
                            {ev.eventName}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-[#367889] dark:text-[#FFF1D6]/75">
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

                    <div className="trio-overview-event-footer mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#367889]/15 pt-3 text-xs text-[#367889] dark:border-[#367889]/30 dark:text-[#FFF1D6]/75">
                      <span>{ev.guestCount.toLocaleString()} guests</span>
                      <span className="font-mono font-medium text-[#092D3B] dark:text-[#F5D45E]">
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
