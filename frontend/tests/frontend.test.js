import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeScheduleNotes,
  splitSummaryParagraphs,
  isTransitionItem,
  resolveEventSchedule,
  countScheduledActivities
} from '../src/utils/scheduleHelpers.js';
import {
  formatCurrency,
  formatDateDisplay,
  formatTime12h,
  formatDurationHuman
} from '../src/utils/formatters.js';
import { computeConsecutiveDates } from '../src/utils/dateHelpers.js';
import { getEventTheme } from '../src/utils/eventTheme.js';
import { api } from '../src/services/api.js';
import { auditApi } from '../src/services/auditApi.js';

test('scheduleHelpers sanitize notes, detect transitions, resolve schedule, and count activities', () => {
  assert.equal(
    sanitizeScheduleNotes('Arrive early. Mandatory 10-minute transition buffer.'),
    'Arrive early.'
  );
  assert.deepEqual(
    splitSummaryParagraphs('First sentence. Second sentence. Third sentence. Fourth sentence.'),
    ['First sentence. Second sentence.', 'Third sentence. Fourth sentence.']
  );

  assert.equal(isTransitionItem({ type: 'transition', name: 'Gap' }), true);
  assert.equal(isTransitionItem({ type: 'activity', name: 'Transition Buffer' }), true);
  assert.equal(isTransitionItem({ type: 'activity', name: 'Opening Keynote' }), false);

  const event = {
    selectedScheduleOption: 'OPTION_B',
    workhorseOutput: {
      dayWiseSchedule: [
        { dayNumber: 1, items: [{ type: 'activity', name: 'Initial Talk' }] }
      ]
    },
    scheduleOptions: {
      optionA: {
        dayWiseSchedule: [
          { dayNumber: 1, items: [{ type: 'activity', name: 'Option A Talk' }] }
        ]
      },
      optionB: {
        dayWiseSchedule: [
          {
            dayNumber: 1,
            items: [
              { type: 'activity', name: 'Keynote' },
              { type: 'transition', durationMinutes: 10 },
              { type: 'activity', name: 'Workshop' }
            ]
          }
        ]
      }
    }
  };

  const resolvedB = resolveEventSchedule(event);
  assert.equal(resolvedB[0].items[0].name, 'Keynote');
  assert.equal(countScheduledActivities(resolvedB), 2);
  assert.equal(
    resolveEventSchedule({ ...event, selectedScheduleOption: 'OPTION_A' })[0].items[0].name,
    'Initial Talk'
  );
});

test('formatters and dateHelpers produce 12-hour times, human durations, currency, and consecutive dates', () => {
  assert.equal(formatTime12h('00:05'), '12:05 AM');
  assert.equal(formatTime12h('12:30'), '12:30 PM');
  assert.equal(formatTime12h('14:45'), '2:45 PM');
  assert.equal(formatTime12h('invalid'), 'invalid');

  assert.equal(formatDurationHuman(45), '45 min');
  assert.equal(formatDurationHuman(120), '2h');
  assert.equal(formatDurationHuman(95), '1h 35m');

  assert.equal(formatDateDisplay('2026-12-09').includes('2026'), true);
  assert.equal(formatCurrency(50000, 'USD').includes('50,000'), true);

  assert.deepEqual(computeConsecutiveDates('2026-12-30', 3), [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01'
  ]);
  assert.deepEqual(computeConsecutiveDates('bad-date', 2), []);
});

test('getEventTheme matches explicit event categories and falls back cleanly', () => {
  const hackathonLight = getEventTheme('Hackathon', 'Campus Hack', false);
  assert.equal(hackathonLight.key, 'hackathon');
  assert.equal(hackathonLight.primaryEmoji, '💻');

  const weddingDark = getEventTheme('Wedding', 'Reception Night', true);
  assert.equal(weddingDark.key, 'wedding');
  assert.ok(weddingDark.headerGradient.includes('linear-gradient'));

  const customTheme = getEventTheme('Unlisted', 'Quarterly Meetup', false);
  assert.equal(customTheme.key, 'default');
});

test('api client deduplicates concurrent GETs, invalidates cache on POST, parses 429 Retry-After, and handles timeouts/aborts', async () => {
  const originalFetch = globalThis.fetch;
  api.clearCache();

  try {
    // 1. Concurrent GET deduplication & short TTL cache invalidation on POST
    let fetchCount = 0;
    globalThis.fetch = async (url, init = {}) => {
      fetchCount++;
      if (url.endsWith('/events/ev-1/revise')) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ event: { id: 'ev-1', count: fetchCount } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    const [first, second] = await Promise.all([
      api.getEvent('ev-1'),
      api.getEvent('ev-1')
    ]);
    assert.equal(fetchCount, 1);
    assert.equal(first.event.id, 'ev-1');
    assert.equal(second.event.id, 'ev-1');

    // Mutation clears /events cache -> subsequent GET fetches fresh response
    await api.reviseEvent('ev-1', { instructions: 'Update plan' });
    const third = await api.getEvent('ev-1');
    assert.equal(fetchCount, 3);
    assert.equal(third.event.count, 3);

    // 2. 429 response parses Retry-After header even with non-JSON error body
    api.clearCache();
    globalThis.fetch = async () =>
      new Response('Too many requests plain text', {
        status: 429,
        headers: { 'Retry-After': '12' }
      });

    await assert.rejects(
      () => api.getEventAgents('ev-429', { bypassCache: true }),
      (err) => {
        assert.equal(err.status, 429);
        assert.equal(err.retryAfterSeconds, 12);
        return true;
      }
    );

    // 3. Internal timeout throws REQUEST_TIMEOUT, whereas caller abort preserves AbortError
    globalThis.fetch = async (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });

    await assert.rejects(
      () => api.getHealth({ bypassCache: true, timeoutMs: 25 }),
      (err) => {
        assert.equal(err.code, 'REQUEST_TIMEOUT');
        return true;
      }
    );

    const callerController = new AbortController();
    const abortedPromise = api.getHealth({
      bypassCache: true,
      timeoutMs: 5000,
      signal: callerController.signal
    });
    callerController.abort();
    await assert.rejects(
      () => abortedPromise,
      (err) => err.name === 'AbortError'
    );
  } finally {
    globalThis.fetch = originalFetch;
    api.clearCache();
  }
});

test('auditApi attaches Authorization Bearer header, requests comparisons cleanly, and returns CSV export text', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let seenAuth = '';
    globalThis.fetch = async (url, init = {}) => {
      seenAuth = init.headers?.Authorization || '';
      if (url.includes('/export?format=csv')) {
        return new Response('Test ID,Status\nSEC-1,PASS', { status: 200 });
      }
      return new Response(JSON.stringify({ audits: [], comparison: { comparable: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    await auditApi.listAudits({ token: 'trio.tok.sig' });
    assert.equal(seenAuth, 'Bearer trio.tok.sig');

    const cmp = await auditApi.compareAudits('run-1', 'run-2');
    assert.equal(cmp.comparison.comparable, true);

    const csvText = await auditApi.exportAuditText('run-1', 'csv');
    assert.ok(csvText.includes('SEC-1,PASS'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
