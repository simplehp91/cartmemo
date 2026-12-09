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

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How a stored ISO date (YYYY-MM-DD) is shown: ja 2026/12/7, en Dec 7, 2026, vi 7/12/2026. */
export function formatDate(ymd: string, locale: 'ja' | 'vi' | 'en'): string {
  const [year, month, day] = ymd.split('-');
  if (!year || !month || !day) return ymd;
  const m = Number(month);
  const d = Number(day);
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return ymd;
  if (locale === 'ja') return `${year}/${m}/${d}`;
  if (locale === 'vi') return `${d}/${m}/${year}`;
  return `${EN_MONTHS[m - 1]} ${d}, ${year}`;
}

function validYmd(year: number, month: number, day: number): string | null {
  if (!(year >= 1900 && year <= 2200)) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Read a date typed by a person into YYYY-MM-DD, or null. Accepts 2026-12-07, 2026/12/7, 2026.12.7,
 * 2026年12月7日, full-width digits, 7/12/2026 (vi: day first) and 12/7/2026 or Dec 7, 2026 (en: month first;
 * a first number above 12 is always the day).
 */
export function parseDateInput(input: string, locale: 'ja' | 'vi' | 'en'): string | null {
  const text = input.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!text) return null;
  let m = /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(text);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/.exec(text);
  if (m) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const year = Number(m[3]);
    const dayFirst = locale === 'vi' || first > 12;
    return dayFirst ? validYmd(year, second, first) : validYmd(year, first, second);
  }
  m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(text);
  if (m) {
    const month = EN_MONTHS.findIndex((name) => m![1]!.toLowerCase().startsWith(name.toLowerCase())) + 1;
    return month > 0 ? validYmd(Number(m[3]), month, Number(m[2])) : null;
  }
  return null;
}

/** Monday and Sunday (ISO dates) of the week that holds `isoTimestamp`, in Japan time. */
export function jstWeekRange(isoTimestamp: string): { start: string; end: string } {
  const [year, month, day] = jstCalendarDate(isoTimestamp).split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const offset = (date.getUTCDay() + 6) % 7;
  const toYmd = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const start = new Date(date.getTime() - offset * 86400000);
  const end = new Date(start.getTime() + 6 * 86400000);
  return { start: toYmd(start), end: toYmd(end) };
}

export function hoursBetween(earlierIso: string, laterIso: string): number {
  return (new Date(laterIso).getTime() - new Date(earlierIso).getTime()) / 3600000;
}
