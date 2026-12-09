import { useEffect } from 'react';
import { api } from '../services/api.js';

const BASE_POLL_MS = 2500;
const MAX_CONSECUTIVE_FAILURES = 5;

/**
 * Shared polling hook that monitors agent execution while pipelineStatus === 'running',
 * applies exponential backoff (or Retry-After on 429), and cancels cleanly on unmount/change.
 */
export function useAgentPipelinePolling({
  eventId,
  pipelineStatus,
  onAgentUpdate,
  onCompleted,
  onError
}) {
  useEffect(() => {
    if (!eventId || pipelineStatus !== 'running') return undefined;

    const controller = new AbortController();
    let timeoutId = null;
    let failureCount = 0;

    const scheduleNext = (delayMs) => {
      if (controller.signal.aborted) return;
      timeoutId = setTimeout(pollOnce, delayMs);
    };

    const pollOnce = async () => {
      if (controller.signal.aborted) return;
      try {
        const agentData = await api.getEventAgents(eventId, {
          signal: controller.signal,
          bypassCache: true
        });
        if (controller.signal.aborted) return;

        failureCount = 0;
        onError?.('');
        onAgentUpdate?.(agentData);

        if (agentData.pipelineStatus !== 'running') {
          const full = await api.getEvent(eventId, {
            signal: controller.signal,
            bypassCache: true
          });
          if (!controller.signal.aborted) {
            onCompleted?.(full.event);
          }
          return;
        }

        scheduleNext(BASE_POLL_MS);
      } catch (err) {
        if (err.name === 'AbortError' || controller.signal.aborted) return;

        failureCount += 1;
        if (failureCount >= MAX_CONSECUTIVE_FAILURES) {
          onError?.(
            `${err.message} (Live updates paused after repeated errors; refresh to retry.)`
          );
          return;
        }

        const backoffMs =
          err.status === 429 && err.retryAfterSeconds
            ? Math.min(30000, err.retryAfterSeconds * 1000)
            : Math.min(30000, BASE_POLL_MS * 2 ** failureCount);

        onError?.(`${err.message} Retrying in ${Math.round(backoffMs / 1000)}s...`);
        scheduleNext(backoffMs);
      }
    };

    scheduleNext(BASE_POLL_MS);

    return () => {
      controller.abort();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [eventId, pipelineStatus, onAgentUpdate, onCompleted, onError]);
}
