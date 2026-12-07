const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** UTC millis of 00:00 JST on the given calendar date. */
export function jstMidnightUtc(ymd: string): number {
  const [year, month, day] = ymd.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;
  return Date.UTC(year, month - 1, day) - JST_OFFSET_MS;
}

export function jstCalendarDate(isoTimestamp: string): string {
  const shifted = new Date(new Date(isoTimestamp).getTime() + JST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** ISO week in Japan Standard Time, Monday-based. Example: 2026-W50. */
export function jstWeekKey(isoTimestamp: string): string {
  const ymd = jstCalendarDate(isoTimestamp);
  const [year, month, day] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const weekYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

/**
 * 1-based day index of the pilot. Day 1 is `pilotStartJst` (a JST calendar date).
 * Returns null for timestamps before the pilot starts.
 */
export function pilotDayNumber(isoTimestamp: string, pilotStartJst: string): number | null {
  const start = jstMidnightUtc(pilotStartJst);
  const time = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(time) || time < start) return null;
  return Math.floor((time - start) / 86400000) + 1;
}

export function formatDate(ymd: string, locale: 'ja' | 'vi' | 'en'): string {
  const [year, month, day] = ymd.split('-');
  if (!year || !month || !day) return ymd;
  const m = Number(month);
  const d = Number(day);
  if (locale === 'ja') return `${year}/${m}/${d}`;
  if (locale === 'vi') return `${d}/${m}/${year}`;
  return `${year}-${month}-${day}`;
}

export function hoursBetween(earlierIso: string, laterIso: string): number {
  return (new Date(laterIso).getTime() - new Date(earlierIso).getTime()) / 3600000;
}
