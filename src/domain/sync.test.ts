import { describe, expect, it } from 'vitest';
import { coverageText, pendingCount, relativeManilaTime, syncCoverage, syncedAgo, type PhoneSync } from './sync.ts';

const order = (deviceId: string, updatedAt: string) => ({ deviceId, updatedAt });

describe('pendingCount', () => {
  const orders = [
    order('A', '2026-11-29T01:00:00.000Z'),
    order('A', '2026-11-29T03:00:00.000Z'), // saved after the last sync
    order('A', '2026-11-29T04:00:00.000Z'), // voided after the last sync (updatedAt bumped)
    order('B', '2026-11-29T05:00:00.000Z'), // another phone's sale: not ours to send
  ];

  it('counts this phone’s sales saved or voided since its last sync', () => {
    expect(pendingCount(orders, 'A', '2026-11-29T02:00:00.000Z')).toBe(2);
  });

  it('counts every sale of this phone when it never synced, and none once synced after them', () => {
    expect(pendingCount(orders, 'A', undefined)).toBe(3);
    expect(pendingCount(orders, 'A', '2026-11-29T06:00:00.000Z')).toBe(0);
  });

  it('a sale at the exact sync time is already synced', () => {
    expect(pendingCount([order('A', '2026-11-29T02:00:00.000Z')], 'A', '2026-11-29T02:00:00.000Z')).toBe(0);
  });
});

describe('syncCoverage: do the totals include every phone?', () => {
  const now = new Date('2026-11-29T10:00:00.000Z'); // 6:00 PM Manila, Nov 29
  const phone = (staffName: string, lastSyncedAt: string): PhoneSync => ({ deviceId: staffName, staffName, lastSyncedAt });

  it('today: complete when every phone synced in the last 15 minutes', () => {
    const c = syncCoverage([phone('A', '2026-11-29T09:50:00.000Z'), phone('B', '2026-11-29T09:46:00.000Z')], '2026-11-29', now);
    expect(c).toEqual({ complete: true, behind: [] });
    expect(coverageText(c, now)).toEqual(['All phones synced']);
  });

  it('today: a phone that last synced earlier is listed, oldest first', () => {
    const c = syncCoverage(
      [phone('A', '2026-11-29T09:55:00.000Z'), phone('Phone B', '2026-11-28T10:12:00.000Z'), phone('C', '2026-11-29T08:00:00.000Z')],
      '2026-11-29',
      now,
    );
    expect(c.complete).toBe(false);
    expect(coverageText(c, now)).toEqual(['Phone B last synced yesterday 6:12 PM', 'C last synced today 4:00 PM']);
  });

  it('a past day: complete once every phone synced after that day ended (Manila midnight)', () => {
    // Nov 28 ends at 2026-11-28T16:00Z.
    const done = syncCoverage([phone('A', '2026-11-28T16:00:00.000Z'), phone('B', '2026-11-29T01:00:00.000Z')], '2026-11-28', now);
    expect(done.complete).toBe(true);
    const late = syncCoverage([phone('A', '2026-11-28T15:59:00.000Z')], '2026-11-28', now);
    expect(late.complete).toBe(false);
  });

  it('no other phones known: complete', () => {
    expect(syncCoverage([], '2026-11-29', now).complete).toBe(true);
  });
});

describe('relativeManilaTime', () => {
  const now = new Date('2026-11-29T10:00:00.000Z');
  it('today, yesterday, then a date; 12-hour clock with midnight and noon', () => {
    expect(relativeManilaTime('2026-11-29T04:00:00.000Z', now)).toBe('today 12:00 PM');
    expect(relativeManilaTime('2026-11-28T16:05:00.000Z', now)).toBe('today 12:05 AM');
    expect(relativeManilaTime('2026-11-28T01:30:00.000Z', now)).toBe('yesterday 9:30 AM');
    expect(relativeManilaTime('2026-11-26T10:12:00.000Z', now)).toBe('Nov 26, 6:12 PM');
  });
});

describe('syncedAgo (status chip)', () => {
  const now = new Date('2026-11-29T10:00:00.000Z');
  it('minutes, then hours, then the Manila time', () => {
    expect(syncedAgo('2026-11-29T09:59:30.000Z', now)).toBe('just now');
    expect(syncedAgo('2026-11-29T09:58:00.000Z', now)).toBe('2 min ago');
    expect(syncedAgo('2026-11-29T08:30:00.000Z', now)).toBe('1 hr ago');
    expect(syncedAgo('2026-11-28T10:12:00.000Z', now)).toBe('yesterday 6:12 PM');
  });
});
