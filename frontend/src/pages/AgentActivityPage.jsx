import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileText, Plus } from 'lucide-react';
import { api } from '../services/api.js';
import { useEventTheme } from '../context/EventThemeContext.jsx';
import { useAgentPipelinePolling } from '../hooks/useAgentPipelinePolling.js';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import { AgentActivityTab } from '../components/workspace/AgentActivityTab.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function AgentActivityPage() {
  const [searchParams] = useSearchParams();
  const initialEventId = searchParams.get('eventId') || '';
  const { activeTheme, applyEventTheme, resetEventTheme } = useEventTheme();
  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState(initialEventId);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api
      .listEvents({ signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const list = res.events || [];
        setEvents(list);
        if (list.length > 0) {
          const matchesQuery = initialEventId && list.some((e) => e.id === initialEventId);
          setSelectedId(matchesQuery ? initialEventId : list[0].id);
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  // Load selected event when selectedId changes and cancel outdated requests
  useEffect(() => {
    if (!selectedId) return undefined;
    const controller = new AbortController();
    setError('');

    api
      .getEvent(selectedId, { signal: controller.signal, bypassCache: true })
      .then((res) => {
        if (!controller.signal.aborted) {
          setSelectedEvent(res.event);
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setError(err.message);
      });

    return () => {
      controller.abort();
      resetEventTheme();
    };
  }, [selectedId, resetEventTheme]);

  useEffect(() => {
    if (selectedEvent?.input) {
      applyEventTheme(selectedEvent.input.eventType, selectedEvent.input.eventName);
    }
  }, [selectedEvent?.input?.eventType, selectedEvent?.input?.eventName, applyEventTheme]);

  const handleAgentUpdate = useCallback((ag) => {
    setSelectedEvent((prev) => (prev ? { ...prev, ...ag } : prev));
  }, []);

  const handlePipelineCompleted = useCallback((completedEvent) => {
    setSelectedEvent(completedEvent);
  }, []);

  useAgentPipelinePolling({
    eventId: selectedId,
    pipelineStatus: selectedEvent?.pipelineStatus,
    onAgentUpdate: handleAgentUpdate,
    onCompleted: handlePipelineCompleted,
    onError: setError
  });

  return (
    <div className="trio-page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="trio-page-title text-xl font-semibold text-slate-900 dark:text-slate-100">Logs</h1>
          <p className="trio-page-subtitle mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect agent execution history, statuses, and audit findings across Mastermind, Workhorse, and Devil's Advocate.
          </p>
        </div>

        {events.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-100"
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.eventName} ({e.pipelineStatus})
                </option>
              ))}
            </select>
            {selectedEvent && (
              <Link
                to={`/events/${selectedEvent.id}`}
                className="trio-btn-secondary rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-violet-700 hover:border-violet-400 dark:border-slate-700 dark:bg-[#101727] dark:text-violet-300 dark:hover:border-violet-500/50"
              >
                Open Workspace
              </Link>
            )}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <div className="trio-card rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
          Loading agent telemetry...
        </div>
      ) : !selectedEvent ? (
        <div className="trio-empty-wrap">
          <EmptyState
            icon={FileText}
            title="No logs recorded yet"
            description="Create an event plan to observe multi-agent execution logs between Mastermind, Workhorse, and Devil's Advocate."
            action={
              <Link
                to="/create"
                className="trio-btn-primary inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              >
                <Plus className="h-3.5 w-3.5" /> Create Event
              </Link>
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div
            className="trio-card flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-xs dark:border-slate-800 dark:bg-[#0f1624]"
            style={{ borderColor: activeTheme.softBorder }}
          >
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Pipeline Status for {selectedEvent.input?.eventName}
            </span>
            <StatusBadge status={selectedEvent.pipelineStatus} />
          </div>
          <AgentActivityTab event={selectedEvent} />
        </div>
      )}
    </div>
  );
}
