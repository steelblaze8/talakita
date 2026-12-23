import { describe, expect, it } from 'vitest';
import { customRange, monthRange, percentChange, previousPeriod, rangeDays, recentMonths, recentWeeks, weekRange } from './periods.ts';

const r = (fromKey: string, toKey: string) => ({ fromKey, toKey });

describe('report periods', () => {
  it('[F12-04] weeks run Monday to Sunday, across months and years', () => {
    expect(weekRange('2026-12-23')).toEqual(r('2026-12-21', '2026-12-27'));
    expect(weekRange('2026-12-21')).toEqual(r('2026-12-21', '2026-12-27'));
    expect(weekRange('2027-01-03')).toEqual(r('2026-12-28', '2027-01-03')); // a Sunday
    expect(recentWeeks('2026-12-23', 2)).toEqual([r('2026-12-21', '2026-12-27'), r('2026-12-14', '2026-12-20')]);
  });

  it('[F12-04] months, leap February included', () => {
    expect(monthRange('2028-02-10')).toEqual(r('2028-02-01', '2028-02-29'));
    expect(monthRange('2026-12-31')).toEqual(r('2026-12-01', '2026-12-31'));
    expect(recentMonths('2027-01-15', 3).map((m) => m.fromKey)).toEqual(['2027-01-01', '2026-12-01', '2026-11-01']);
    expect(rangeDays(monthRange('2026-04-05'))).toBe(30);
  });

  it('[F12-04] a custom range has no future days and From is never after To', () => {
    expect(customRange('2026-12-01', '2026-12-31', '2026-12-23')).toEqual(r('2026-12-01', '2026-12-23'));
    expect(customRange('2026-12-20', '2026-12-10', '2026-12-23')).toEqual(r('2026-12-10', '2026-12-10'));
  });

  it('[F12-05] compares with the period before; a running one only with the days so far', () => {
    const today = '2026-12-23';
    expect(previousPeriod('day', r(today, today), today)).toEqual({ range: r('2026-12-16', '2026-12-16'), soFar: false });
    expect(previousPeriod('week', weekRange(today), today)).toEqual({ range: r('2026-12-14', '2026-12-16'), soFar: true });
    expect(previousPeriod('week', r('2026-12-14', '2026-12-20'), today)).toEqual({ range: r('2026-12-07', '2026-12-13'), soFar: false });
    expect(previousPeriod('month', monthRange('2026-03-31'), '2026-03-31')).toEqual({ range: r('2026-02-01', '2026-02-28'), soFar: false });
    expect(previousPeriod('month', monthRange('2026-03-30'), '2026-03-30')).toEqual({ range: r('2026-02-01', '2026-02-28'), soFar: true });
    expect(previousPeriod('quarter', r('2026-01-01', '2026-03-31'), today)).toEqual({ range: r('2025-10-01', '2025-12-31'), soFar: false });
    expect(previousPeriod('custom', r('2026-12-11', '2026-12-20'), today)).toEqual({ range: r('2026-12-01', '2026-12-10'), soFar: false });
  });

  it('[F12-05] percent change, none without earlier sales', () => {
    expect(percentChange(11_200, 10_000)).toBe(12);
    expect(percentChange(5000, 10_000)).toBe(-50);
    expect(percentChange(5000, 0)).toBeNull();
  });
});
