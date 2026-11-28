/**
 * Manila calendar helpers (HANDOFF §5.5). Records store UTC; every "day" and
 * "quarter" is computed in Asia/Manila via Intl.DateTimeFormat.
 */
import { MANILA_TIME_ZONE, MANILA_UTC_OFFSET_HOURS } from './constants.ts';

export type Quarter = 1 | 2 | 3 | 4;

export interface QuarterRef {
  year: number;
  quarter: Quarter;
}

/** Inclusive range of Manila calendar days, as 'YYYY-MM-DD' keys. */
export interface DayRange {
  fromKey: string;
  toKey: string;
}

export interface ManilaParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function toDate(value: string | Date): Date {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) throw new RangeError(`invalid timestamp: ${String(value)}`);
  return d;
}

export function manilaParts(value: string | Date): ManilaParts {
  const parts = partsFormatter.formatToParts(toDate(value));
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

const pad = (n: number, len = 2): string => String(n).padStart(len, '0');

/** Manila calendar day of a UTC timestamp, e.g. '2026-04-01'. Sorts correctly as a string. */
export function manilaDateKey(value: string | Date): string {
  const p = manilaParts(value);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** 'YYYY-MM-DD HH:mm' in Manila time (CSV format, §7.1). */
export function manilaDateTime(value: string | Date): string {
  const p = manilaParts(value);
  return `${manilaDateKey(value)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** 'YYYYMMDD-HHmm' in Manila time (backup filename, §7.2). */
export function manilaStamp(value: string | Date): string {
  const p = manilaParts(value);
  return `${p.year}${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}`;
}

export function quarterOfMonth(month: number): Quarter {
  return (Math.floor((month - 1) / 3) + 1) as Quarter;
}

/** Manila calendar quarter of a UTC timestamp. */
export function manilaQuarter(value: string | Date): QuarterRef {
  const p = manilaParts(value);
  return { year: p.year, quarter: quarterOfMonth(p.month) };
}

export function quarterLabel(q: QuarterRef): string {
  return `Q${q.quarter} ${q.year}`;
}

/** Filename-safe range label, e.g. '2026-Q2'. */
export function quarterSlug(q: QuarterRef): string {
  return `${q.year}-Q${q.quarter}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function quarterDayRange(q: QuarterRef): DayRange {
  const firstMonth = (q.quarter - 1) * 3 + 1;
  const lastMonth = firstMonth + 2;
  return {
    fromKey: `${q.year}-${pad(firstMonth)}-01`,
    toKey: `${q.year}-${pad(lastMonth)}-${pad(daysInMonth(q.year, lastMonth))}`,
  };
}

/** Day range from Jan 1 of the quarter's year to the quarter's last day. */
export function yearToDateRange(q: QuarterRef): DayRange {
  return { fromKey: `${q.year}-01-01`, toKey: quarterDayRange(q).toKey };
}

export function previousQuarter(q: QuarterRef): QuarterRef {
  return q.quarter === 1 ? { year: q.year - 1, quarter: 4 } : { year: q.year, quarter: (q.quarter - 1) as Quarter };
}

/** The current Manila quarter and the `count - 1` before it, newest first (quarter picker). */
export function recentQuarters(now: string | Date, count: number): QuarterRef[] {
  const out: QuarterRef[] = [];
  let q = manilaQuarter(now);
  for (let i = 0; i < count; i++) {
    out.push(q);
    q = previousQuarter(q);
  }
  return out;
}

export function isInRange(dateKey: string, range: DayRange): boolean {
  return dateKey >= range.fromKey && dateKey <= range.toKey;
}

/** UTC instant of 00:00 Manila on a day key, e.g. '2026-04-01' → '2026-03-31T16:00:00.000Z'. */
export function manilaDayStartUtc(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, -MANILA_UTC_OFFSET_HOURS)).toISOString();
}

/** Shifts a 'YYYY-MM-DD' key by whole days: addDays('2026-03-31', 1) → '2026-04-01'. */
export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Half-open UTC interval [start, end) covering a Manila day range, for index queries. */
export function dayRangeToUtc(range: DayRange): { startUtc: string; endUtc: string } {
  return { startUtc: manilaDayStartUtc(range.fromKey), endUtc: manilaDayStartUtc(addDays(range.toKey, 1)) };
}

/** Canonical ISO form (toISOString), so stored timestamps sort correctly as strings. */
export function normalizeIso(value: string): string {
  return toDate(value).toISOString();
}

/** Whole days between two timestamps (floor), for the backup reminder. */
export function daysBetween(from: string | Date, to: string | Date): number {
  return Math.floor((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}
