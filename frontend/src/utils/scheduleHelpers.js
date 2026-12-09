/**
 * Shared schedule & summary presentation helpers used across Overview, Schedule, and PDF export.
 */

export function sanitizeScheduleNotes(notes) {
  if (!notes) return '';
  return String(notes)
    .replace(/mandatory\s+\d+\s*-?\s*minute\s+transition\s+buffer\.?/gi, '')
    .trim();
}

export function splitSummaryParagraphs(text) {
  if (!text || typeof text !== 'string') return [];
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) return [text.trim()];
  const out = [];
  for (let i = 0; i < sentences.length; i += 2) {
    out.push(sentences.slice(i, i + 2).join(' '));
  }
  return out;
}

export function isTransitionItem(item) {
  if (!item) return false;
  return (
    item.type === 'transition' ||
    /^transition(\s+buffer)?$/i.test(String(item.name || '').trim())
  );
}

export function resolveEventSchedule(event) {
  if (!event) return [];
  if (
    event.selectedScheduleOption === 'OPTION_B' &&
    event.scheduleOptions?.optionB?.dayWiseSchedule
  ) {
    return event.scheduleOptions.optionB.dayWiseSchedule;
  }
  return (
    event.workhorseOutput?.dayWiseSchedule ||
    event.scheduleOptions?.optionA?.dayWiseSchedule ||
    []
  );
}

export function countScheduledActivities(dayWiseSchedule = []) {
  return dayWiseSchedule.reduce(
    (sum, day) =>
      sum + (day.items || []).filter((it) => it.type === 'activity').length,
    0
  );
}
