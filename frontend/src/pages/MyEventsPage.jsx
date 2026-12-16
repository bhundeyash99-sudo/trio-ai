import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../services/api.js';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import { formatCurrency, formatDateDisplay } from '../utils/formatters.js';
import { getEventTheme } from '../utils/eventTheme.js';

export function MyEventsPage() {
  const [events, setEvents] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchEvents = async () => {
    try {
      setLoading(true);
      const res = await api.listEvents();
      setEvents(res.events || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}" and its agent history?`)) return;
    try {
      await api.deleteEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const filtered = events.filter((e) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.eventName.toLowerCase().includes(q) ||
      e.eventType.toLowerCase().includes(q)
    );
  });

  return (
    <div className="trio-page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="trio-page-title text-xl font-semibold text-slate-900 dark:text-slate-100">My Events</h1>
          <p className="trio-page-subtitle mt-1 text-sm text-slate-600 dark:text-slate-400">
            Open any event workspace to inspect schedules, budgets, checklists, and risk reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter events..."
              className="h-9 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-800 dark:bg-[#101727] dark:text-slate-100 dark:placeholder-slate-500"
            />
          </div>
          <Link
            to="/create"
            className="trio-btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            <Plus className="h-3.5 w-3.5" /> New Event
          </Link>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <div className="trio-card rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
          Loading events...
        </div>
      ) : filtered.length === 0 ? (
        <div className="trio-empty-wrap">
          <EmptyState
            icon={CalendarDays}
            title={query ? 'No matching events' : 'No events created yet'}
            description={
              query
                ? 'Try clearing your search filter.'
                : 'Create your first event to see Mastermind, Workhorse, and Devil’s Advocate in action.'
            }
          />
        </div>
      ) : (
        <div className="trio-table-wrap overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#101727]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-[#0d1422] dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Dates</th>
                <th className="px-4 py-3 font-semibold">Guests</th>
                <th className="px-4 py-3 font-semibold">Budget</th>
                <th className="px-4 py-3 font-semibold">Checklist</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.map((ev) => {
                const rowTheme = getEventTheme(ev.eventType, ev.eventName);
                return (
                  <tr key={ev.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#151e30]/60">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm leading-none" aria-hidden="true">
                          {rowTheme.primaryEmoji}
                        </span>
                        <Link
                          to={`/events/${ev.id}`}
                          className="font-semibold text-slate-900 hover:text-violet-600 dark:text-slate-100 dark:hover:text-violet-300"
                        >
                          {ev.eventName}
                        </Link>
                      </div>
                      <div className="pl-6 text-[11px] text-slate-500 dark:text-slate-400">{ev.eventType}</div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                      {formatDateDisplay(ev.startDate)} ({ev.durationDays}d)
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                      {ev.guestCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                      {formatCurrency(ev.totalBudget, ev.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                      {ev.checklistProgress?.completed || 0}/{ev.checklistProgress?.total || 0}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        status={
                          ev.pipelineStatus === 'running'
                            ? 'running'
                            : ev.pipelineStatus === 'failed'
                              ? 'failed'
                              : ev.verificationStatus || 'UNVERIFIED'
                        }
                      />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/events/${ev.id}`}
                          className="trio-btn-secondary rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:border-violet-400 hover:text-violet-700 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200 dark:hover:border-violet-500/50 dark:hover:text-violet-300"
                        >
                          Open
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(ev.id, ev.eventName)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                          title="Delete event"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
