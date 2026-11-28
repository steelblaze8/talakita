import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  isInRange,
  manilaDateKey,
  manilaDateTime,
  manilaDayStartUtc,
  manilaParts,
  manilaQuarter,
  manilaStamp,
  previousQuarter,
  quarterDayRange,
  quarterLabel,
  quarterOfMonth,
  quarterSlug,
  recentQuarters,
  yearToDateRange,
} from './time.ts';

describe('Manila day boundaries (§5.5)', () => {
  it('2026-03-31T16:30:00Z is April 1 in Manila (Q2)', () => {
    expect(manilaDateKey('2026-03-31T16:30:00Z')).toBe('2026-04-01');
    expect(manilaQuarter('2026-03-31T16:30:00Z')).toEqual({ year: 2026, quarter: 2 });
  });

  it('15:59:59Z is still the same Manila day; 16:00Z is the next', () => {
    expect(manilaDateKey('2026-03-31T15:59:59Z')).toBe('2026-03-31');
    expect(manilaDateKey('2026-03-31T16:00:00Z')).toBe('2026-04-01');
  });

  it('year rollover: Dec 31 16:00Z is Jan 1 next year, Q1', () => {
    expect(manilaQuarter('2026-12-31T16:00:00Z')).toEqual({ year: 2027, quarter: 1 });
    expect(manilaQuarter('2026-12-31T15:59:00Z')).toEqual({ year: 2026, quarter: 4 });
  });

  it('accepts Date objects and formats midnight as 00, not 24', () => {
    const d = new Date('2026-06-30T16:05:00Z'); // 00:05 Jul 1 Manila
    expect(manilaParts(d)).toEqual({ year: 2026, month: 7, day: 1, hour: 0, minute: 5 });
    expect(manilaDateTime(d)).toBe('2026-07-01 00:05');
  });

  it('formats a backup stamp', () => {
    expect(manilaStamp('2026-11-28T15:34:00Z')).toBe('20261128-2334');
  });

  it('rejects invalid timestamps', () => {
    expect(() => manilaDateKey('not a date')).toThrow(RangeError);
  });

  it('day start in UTC', () => {
    expect(manilaDayStartUtc('2026-04-01')).toBe('2026-03-31T16:00:00.000Z');
    expect(manilaDateKey(manilaDayStartUtc('2026-04-01'))).toBe('2026-04-01');
  });
});

describe('quarters', () => {
  it.each([
    [1, 1],
    [3, 1],
    [4, 2],
    [6, 2],
    [7, 3],
    [9, 3],
    [10, 4],
    [12, 4],
  ])('month %s is Q%s', (m, q) => {
    expect(quarterOfMonth(m)).toBe(q);
  });

  it('day ranges cover the calendar quarter, including leap February', () => {
    expect(quarterDayRange({ year: 2026, quarter: 1 })).toEqual({ fromKey: '2026-01-01', toKey: '2026-03-31' });
    expect(quarterDayRange({ year: 2026, quarter: 2 })).toEqual({ fromKey: '2026-04-01', toKey: '2026-06-30' });
    expect(quarterDayRange({ year: 2026, quarter: 3 })).toEqual({ fromKey: '2026-07-01', toKey: '2026-09-30' });
    expect(quarterDayRange({ year: 2026, quarter: 4 })).toEqual({ fromKey: '2026-10-01', toKey: '2026-12-31' });
  });

  it('year-to-date range runs from Jan 1 to quarter end', () => {
    expect(yearToDateRange({ year: 2026, quarter: 3 })).toEqual({ fromKey: '2026-01-01', toKey: '2026-09-30' });
  });

  it('previous quarter wraps the year', () => {
    expect(previousQuarter({ year: 2026, quarter: 1 })).toEqual({ year: 2025, quarter: 4 });
    expect(previousQuarter({ year: 2026, quarter: 3 })).toEqual({ year: 2026, quarter: 2 });
  });

  it('recent quarters, newest first, across a year boundary', () => {
    expect(recentQuarters('2026-02-10T00:00:00Z', 3)).toEqual([
      { year: 2026, quarter: 1 },
      { year: 2025, quarter: 4 },
      { year: 2025, quarter: 3 },
    ]);
  });

  it('labels', () => {
    expect(quarterLabel({ year: 2026, quarter: 2 })).toBe('Q2 2026');
    expect(quarterSlug({ year: 2026, quarter: 2 })).toBe('2026-Q2');
  });

  it('isInRange is inclusive on both ends', () => {
    const r = { fromKey: '2026-04-01', toKey: '2026-04-30' };
    expect(isInRange('2026-04-01', r)).toBe(true);
    expect(isInRange('2026-04-30', r)).toBe(true);
    expect(isInRange('2026-03-31', r)).toBe(false);
    expect(isInRange('2026-05-01', r)).toBe(false);
  });
});

describe('daysBetween', () => {
  it('floors whole days', () => {
    expect(daysBetween('2026-04-01T00:00:00Z', '2026-04-08T00:00:00Z')).toBe(7);
    expect(daysBetween('2026-04-01T00:00:00Z', '2026-04-07T23:59:59Z')).toBe(6);
  });
});
