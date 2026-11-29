import { describe, expect, it } from 'vitest';
import { copyrightLine, copyrightYears, manilaYear } from './branding.ts';

describe('copyright years (Manila time)', () => {
  it('shows only the start year during the start year', () => {
    expect(copyrightYears(2026, new Date('2026-06-15T04:00:00Z'))).toBe('2026');
  });

  it('shows a range from the next year on', () => {
    expect(copyrightYears(2026, new Date('2027-03-01T04:00:00Z'))).toBe('2026–2027');
    expect(copyrightYears(2026, new Date('2031-12-31T04:00:00Z'))).toBe('2026–2031');
  });

  it('uses Manila New Year, not UTC: 4 PM UTC on Dec 31 is already Jan 1 in Manila', () => {
    const newYearManila = new Date('2026-12-31T16:00:00Z');
    expect(manilaYear(newYearManila)).toBe(2027);
    expect(copyrightYears(2026, newYearManila)).toBe('2026–2027');
    expect(copyrightYears(2026, new Date('2026-12-31T15:59:59Z'))).toBe('2026');
  });

  it('works for any start year, and a clock set in the past never shows a backwards range', () => {
    expect(copyrightYears(2030, new Date('2032-05-05T00:00:00Z'))).toBe('2030–2032');
    expect(copyrightYears(2026, new Date('2024-01-10T00:00:00Z'))).toBe('2026');
  });

  it('builds the full line', () => {
    expect(copyrightLine('Acme', 2026, new Date('2027-01-05T00:00:00Z'))).toBe('© 2026–2027 Acme. All rights reserved.');
  });
});
