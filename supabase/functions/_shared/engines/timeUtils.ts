/**
 * Deterministic date and time calculation utilities for TRIO AI (Deno Edge & Node compatible).
 * All times are handled in minutes from midnight (0 - 1439) for exact arithmetic.
 */

export function parseTimeToMinutes(timeStr: unknown): number | null {
  if (typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(totalMinutes: number): string | null {
  if (!Number.isFinite(totalMinutes)) return null;
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatMinutesHuman(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes)) return '0m';
  const sign = totalMinutes < 0 ? '-' : '';
  const abs = Math.abs(Math.round(totalMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m}m`;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

export function computeConsecutiveDates(startDateStr: string, durationDays: number): string[] {
  const match = String(startDateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid startDate format: ${startDateStr}. Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);

  const dates: string[] = [];
  for (let i = 0; i < durationDays; i++) {
    const dt = new Date(Date.UTC(year, month, day + i));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
  }
  return dates;
}

export function areDatesConsecutive(dates: string[]): boolean {
  if (!Array.isArray(dates) || dates.length === 0) return false;
  if (dates.length === 1) return /^\d{4}-\d{2}-\d{2}$/.test(dates[0]);
  try {
    const expected = computeConsecutiveDates(dates[0], dates.length);
    return expected.every((d, idx) => d === dates[idx]);
  } catch {
    return false;
  }
}

export function roundUpToNearest(value: number, step = 5): number {
  return Math.ceil(value / step) * step;
}
