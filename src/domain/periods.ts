/** Report periods and what they are compared with (specs/v4 F12-04, F12-05). Manila day keys only. */
import { addDays, previousQuarter, quarterDayRange, quarterOfMonth, type DayRange } from './time.ts';

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'custom';

const utc = (key: string): Date => new Date(`${key}T00:00:00Z`);

/** Days in a range, both ends included. */
export function rangeDays(range: DayRange): number {
  return Math.round((utc(range.toKey).getTime() - utc(range.fromKey).getTime()) / 86_400_000) + 1;
}

/** Monday to Sunday around a day (F12-04). */
export function weekRange(dateKey: string): DayRange {
  const sinceMonday = (utc(dateKey).getUTCDay() + 6) % 7;
  const fromKey = addDays(dateKey, -sinceMonday);
  return { fromKey, toKey: addDays(fromKey, 6) };
}

/** The calendar month around a day. */
export function monthRange(dateKey: string): DayRange {
  const fromKey = `${dateKey.slice(0, 7)}-01`;
  const next = addDays(fromKey, 31); // always in the next month
  return { fromKey, toKey: addDays(`${next.slice(0, 7)}-01`, -1) };
}

/** This week and the ones before it, newest first (week picker). */
export function recentWeeks(todayKey: string, count: number): DayRange[] {
  return Array.from({ length: count }, (_, i) => weekRange(addDays(todayKey, -7 * i)));
}

/** This month and the ones before it, newest first (month picker). */
export function recentMonths(todayKey: string, count: number): DayRange[] {
  const out: DayRange[] = [];
  let range = monthRange(todayKey);
  for (let i = 0; i < count; i++) {
    out.push(range);
    range = monthRange(addDays(range.fromKey, -1));
  }
  return out;
}

export interface PreviousPeriod {
  range: DayRange;
  /** The period is still running, so only the same number of days is compared. */
  soFar: boolean;
}

function fullPrevious(kind: PeriodKind, range: DayRange): DayRange {
  switch (kind) {
    case 'day':
    case 'week':
      return { fromKey: addDays(range.fromKey, -7), toKey: addDays(range.toKey, -7) };
    case 'month':
      return monthRange(addDays(range.fromKey, -1));
    case 'quarter': {
      const [year, month] = range.fromKey.split('-').map(Number) as [number, number];
      return quarterDayRange(previousQuarter({ year, quarter: quarterOfMonth(month) }));
    }
    case 'custom': {
      const n = rangeDays(range);
      return { fromKey: addDays(range.fromKey, -n), toKey: addDays(range.fromKey, -1) };
    }
  }
}

/** What a period is compared with (F12-05). A running one compares only the days so far. */
export function previousPeriod(kind: PeriodKind, range: DayRange, todayKey: string): PreviousPeriod {
  const full = fullPrevious(kind, range);
  if (todayKey >= range.toKey) return { range: full, soFar: false };
  const elapsed = Math.max(1, rangeDays({ fromKey: range.fromKey, toKey: todayKey }));
  const toKey = addDays(full.fromKey, elapsed - 1);
  return { range: { fromKey: full.fromKey, toKey: toKey < full.toKey ? toKey : full.toKey }, soFar: true };
}

/** Whole-percent change, or null when there was nothing to compare with. */
export function percentChange(current: number, before: number): number | null {
  return before > 0 ? Math.round(((current - before) / before) * 100) : null;
}

/** A custom range made valid: no future days, From never after To (F12-04). */
export function customRange(fromKey: string, toKey: string, todayKey: string): DayRange {
  const to = toKey > todayKey ? todayKey : toKey;
  return { fromKey: fromKey > to ? to : fromKey, toKey: to };
}
