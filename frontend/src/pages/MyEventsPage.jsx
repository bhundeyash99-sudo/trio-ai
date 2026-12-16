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
    <div className="trio-page trio-teal-page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="trio-page-title text-xl font-semibold text-[#092D3B] dark:text-[#FFF1D6]">My Events</h1>
          <p className="trio-page-subtitle mt-1 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
            Open any event workspace to inspect schedules, budgets, checklists, and risk reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#367889] dark:text-[#FFF1D6]/60" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter events..."
              className="h-9 rounded-lg border border-[#367889]/35 bg-white pl-8 pr-3 text-xs text-[#092D3B] placeholder-[#367889]/70 focus:border-[#092D3B] focus:outline-none dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:placeholder-[#FFF1D6]/45"
            />
          </div>
          <Link
            to="/create"
            className="trio-btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#123F50] px-3.5 text-xs font-semibold text-white hover:bg-[#092D3B]"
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
                          className="font-semibold text-[#092D3B] hover:text-[#367889] dark:text-[#FFF1D6] dark:hover:text-[#F5D45E]"
                        >
                          {ev.eventName}
                        </Link>
                      </div>
                      <div className="pl-6 text-[11px] text-[#367889] dark:text-[#FFF1D6]/70">{ev.eventType}</div>
                    </td>
                    <td className="px-4 py-3.5 text-[#123F50] dark:text-[#FFF1D6]/85">
                      {formatDateDisplay(ev.startDate)} ({ev.durationDays}d)
                    </td>
                    <td className="px-4 py-3.5 text-[#123F50] dark:text-[#FFF1D6]/85">
                      {ev.guestCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#092D3B] dark:text-[#F5D45E]">
                      {formatCurrency(ev.totalBudget, ev.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-[#123F50] dark:text-[#FFF1D6]/85">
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
                          className="trio-btn-secondary rounded-md border border-[#367889]/35 bg-white px-2.5 py-1 font-medium text-[#092D3B] hover:border-[#367889] hover:bg-[#FFF1D6] dark:border-[#367889]/50 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:hover:border-[#F5D45E] dark:hover:text-[#F5D45E]"
                        >
                          Open
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(ev.id, ev.eventName)}
                          className="rounded-md p-1.5 text-[#367889] hover:bg-[#F18B72]/20 hover:text-[#092D3B] dark:text-[#FFF1D6]/65 dark:hover:bg-[#F18B72]/20 dark:hover:text-[#F18B72]"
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
