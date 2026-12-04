import { describe, expect, it } from 'vitest';
import { DAY_CLOSES_HEADER, dayClosesCsv, CSV_BOM } from './csv.ts';
import {
  DayCloseError,
  closeHistory,
  closeIsStale,
  closeReminderDue,
  closeStatusText,
  closesForDate,
  createDayClose,
  currentClose,
  denominationTotal,
  expectedSalesFor,
  lastStartingCash,
  varianceKind,
  varianceLabel,
} from './dayClose.ts';
import { voidOrder } from './order.ts';
import { makeDayClose, makeOrder } from './testing/fixtures.ts';

const day = '2026-04-10';
// Manila is UTC+8: 2026-04-10 00:00 Manila = 2026-04-09T16:00Z.
const sale = (id: string, net: number, createdAt: string, deviceId = 'dev-a') =>
  makeOrder({ id, deviceId, createdAt, grossCentavos: net, netCentavos: net });

const orders = [
  sale('o1', 200_000, '2026-04-10T02:00:00.000Z'),
  sale('o2', 124_000, '2026-04-10T10:00:00.000Z'),
  voidOrder(sale('o3', 12_000, '2026-04-10T03:00:00.000Z'), 'wrong item', '2026-04-10T03:05:00.000Z'),
  sale('o4', 99_900, '2026-04-10T04:00:00.000Z', 'dev-b'), // other phone
  sale('o5', 5000, '2026-04-09T15:59:00.000Z'), // 23:59 on Apr 9 Manila
  sale('o6', 7000, '2026-04-10T16:00:00.000Z'), // 00:00 on Apr 11 Manila
];
const ctx = { now: '2026-04-10T13:00:00.000Z', newId: () => 'close-1', today: day };

describe('expected sales (HANDOFF_v2 §4.1)', () => {
  it('this device only, voids excluded, Manila day boundaries', () => {
    expect(expectedSalesFor(orders, 'dev-a', day)).toEqual({ salesCentavos: 324_000, orderCount: 2 });
    expect(expectedSalesFor(orders, 'dev-b', day)).toEqual({ salesCentavos: 99_900, orderCount: 1 });
    expect(expectedSalesFor(orders, 'dev-a', '2026-04-09')).toEqual({ salesCentavos: 5000, orderCount: 1 });
    expect(expectedSalesFor(orders, 'dev-a', '2026-04-11')).toEqual({ salesCentavos: 7000, orderCount: 1 });
  });
});

describe('worked example (§4.4)', () => {
  it('start ₱500, sales ₱3,240 (voided ₱120 excluded), counted ₱3,720 → expected ₱3,740, Short ₱20.00', () => {
    const c = createDayClose(
      { deviceId: 'dev-a', staffName: "Ana's phone", businessDate: day, startingCashCentavos: 50_000, countedCashCentavos: 372_000 },
      orders,
      ctx,
    );
    expect(c).toEqual({
      id: 'close-1',
      businessId: 'stall', // until per-business closes (T10)
      deviceId: 'dev-a',
      staffName: "Ana's phone",
      businessDate: day,
      startingCashCentavos: 50_000,
      expectedSalesCentavos: 324_000,
      expectedCashCentavos: 374_000,
      countedCashCentavos: 372_000,
      varianceCentavos: -2000,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    });
    expect(varianceLabel(c.varianceCentavos)).toBe('Short ₱20.00');
    expect(closeStatusText(c)).toBe("Closed by Ana's phone · Short ₱20.00");
  });
});

describe('variance and denominations', () => {
  it('labels sign', () => {
    expect([varianceLabel(2550), varianceLabel(-1), varianceLabel(0)]).toEqual(['Over ₱25.50', 'Short ₱0.01', 'Balanced']);
    expect([varianceKind(1), varianceKind(-1), varianceKind(0)]).toEqual(['over', 'short', 'balanced']);
  });

  it('adds bills by value and coins as an amount', () => {
    expect(denominationTotal({ '1000': 3, '500': 1, '200': 0, '100': 2, '50': 1, '20': 1, coins: 1550 })).toBe(
      300_000 + 50_000 + 20_000 + 5000 + 2000 + 1550,
    );
    expect(denominationTotal({})).toBe(0);
  });

  it.each([
    [{ '1000': -1 }, /whole number/],
    [{ '1000': 1.5 }, /whole number/],
    [{ '10': 1 }, /unknown denomination 10/],
  ])('rejects %j', (d, msg) => {
    expect(() => denominationTotal(d)).toThrow(msg);
  });
});

describe('createDayClose validation', () => {
  const base = { deviceId: 'dev-a', staffName: 'A', businessDate: day, startingCashCentavos: 0, countedCashCentavos: 0 };

  it('allows a past date, refuses a future one', () => {
    expect(createDayClose({ ...base, businessDate: '2026-04-01' }, orders, ctx).businessDate).toBe('2026-04-01');
    expect(() => createDayClose({ ...base, businessDate: '2026-04-11' }, orders, ctx)).toThrow(/hasn’t happened yet/);
  });

  it.each([
    [{ businessDate: '10/04/2026' }, /valid date/],
    [{ businessDate: '2026-13-45' }, /valid date/],
    [{ startingCashCentavos: -1 }, /starting cash/],
    [{ countedCashCentavos: 0.5 }, /counted cash/],
    [{ countedCashCentavos: 100, denominations: { '20': 1 } }, /don’t add up/],
    [{ note: 'x'.repeat(201) }, /note is longer/],
  ])('rejects %j', (patch, msg) => {
    expect(() => createDayClose({ ...base, ...patch }, orders, ctx)).toThrow(DayCloseError);
    expect(() => createDayClose({ ...base, ...patch }, orders, ctx)).toThrow(msg);
  });

  it('keeps denominations, a trimmed note and supersedesId', () => {
    const c = createDayClose(
      { ...base, countedCashCentavos: 2000, denominations: { '20': 1 }, note: '  short ng ₱20 ', supersedesId: 'old' },
      orders,
      ctx,
    );
    expect(c).toMatchObject({ denominations: { '20': 1 }, note: 'short ng ₱20', supersedesId: 'old' });
    expect(createDayClose({ ...base, note: '   ' }, orders, ctx)).not.toHaveProperty('note');
  });
});

describe('re-close chain and "sales changed"', () => {
  const first = makeDayClose({ id: 'c1', deviceId: 'dev-a', businessDate: day, expectedSalesCentavos: 324_000, createdAt: '2026-04-10T13:00:00.000Z' });
  const second = makeDayClose({ id: 'c2', deviceId: 'dev-a', businessDate: day, supersedesId: 'c1', createdAt: '2026-04-10T14:00:00.000Z' });
  const other = makeDayClose({ id: 'c3', deviceId: 'dev-b', staffName: "Ben's phone", businessDate: day, countedCashCentavos: 100_000 });
  const older = makeDayClose({ id: 'c0', deviceId: 'dev-a', businessDate: '2026-04-09', startingCashCentavos: 30_000 });

  it('current close is the newest one not superseded; history keeps both, flagged', () => {
    const all = [first, second, other, older];
    expect(currentClose(all, 'dev-a', day)?.id).toBe('c2');
    expect(currentClose(all, 'dev-a', '2026-04-08')).toBeUndefined();
    expect(closeHistory(all).map((r) => [r.close.id, r.superseded])).toEqual([
      ['c2', false],
      ['c1', true],
      ['c3', false],
      ['c0', false],
    ]);
    expect(closeHistory(all, { fromKey: '2026-04-09', toKey: '2026-04-09' }).map((r) => r.close.id)).toEqual(['c0']);
  });

  it('stale when sales change, a void happens, or an order is added after the close', () => {
    expect(closeIsStale(first, orders)).toBe(false);
    const later = sale('o7', 1000, '2026-04-10T13:30:00.000Z');
    expect(closeIsStale(first, [...orders, later])).toBe(true);
    const voidedLater = orders.map((o) => (o.id === 'o2' ? voidOrder(o, 'x', '2026-04-10T13:30:00.000Z') : o));
    expect(closeIsStale(first, voidedLater)).toBe(true);
    // A void plus an equal new sale keeps the sum but is still a change.
    const swap = [...voidedLater, sale('o8', 124_000, '2026-04-10T13:31:00.000Z')];
    expect(expectedSalesFor(swap, 'dev-a', day).salesCentavos).toBe(324_000);
    expect(closeIsStale(first, swap)).toBe(true);
    // Another phone's later sale doesn't affect this phone's close.
    expect(closeIsStale(first, [...orders, sale('o9', 500, '2026-04-10T13:30:00.000Z', 'dev-b')])).toBe(false);
  });

  it('prefills starting cash from this device’s latest close', () => {
    expect(lastStartingCash([older, first, other], 'dev-a')).toBe(first.startingCashCentavos);
    expect(lastStartingCash([older], 'dev-a')).toBe(30_000);
    expect(lastStartingCash([], 'dev-a')).toBe(0);
  });

  it('daily summary: each phone’s current close plus a combined line', () => {
    const s = closesForDate([first, second, other, older], day);
    expect(s.closes.map((c) => c.id)).toEqual(['c2', 'c3']); // Ana's, Ben's
    expect(s.combined).toEqual({
      expectedCashCentavos: second.expectedCashCentavos + other.expectedCashCentavos,
      countedCashCentavos: second.countedCashCentavos + other.countedCashCentavos,
      varianceCentavos: second.varianceCentavos + other.varianceCentavos,
    });
    expect(closesForDate([], day)).toEqual({ closes: [], combined: { expectedCashCentavos: 0, countedCashCentavos: 0, varianceCentavos: 0 } });
  });

  it('reminder after 8 PM Manila until today is closed on this phone', () => {
    const at7pm = '2026-04-10T11:00:00.000Z';
    const at8pm = '2026-04-10T12:00:00.000Z';
    expect(closeReminderDue(at7pm, [], 'dev-a')).toBe(false);
    expect(closeReminderDue(at8pm, [], 'dev-a')).toBe(true);
    expect(closeReminderDue(at8pm, [other], 'dev-a')).toBe(true);
    expect(closeReminderDue(at8pm, [first], 'dev-a')).toBe(false);
  });

  it('day closes CSV: columns, oldest first, superseded flag', () => {
    const csv = dayClosesCsv([first, second, other, older], { fromKey: '2026-04-09', toKey: day });
    const lines = csv.replace(CSV_BOM, '').trimEnd().split('\r\n');
    expect(lines[0]).toBe(DAY_CLOSES_HEADER.join(','));
    expect(lines[0]).toBe(
      'date,staff,device,starting_cash,expected_sales,expected_cash,counted_cash,variance,note,superseded,closed_at',
    );
    expect(lines.slice(1).map((l) => l.split(',').slice(0, 3).concat(l.split(',').slice(-2)))).toEqual([
      ['2026-04-09', "Ana's phone", 'dev-a', 'no', '2026-04-10 21:00'],
      ['2026-04-10', "Ben's phone", 'dev-b', 'no', '2026-04-10 21:00'],
      ['2026-04-10', "Ana's phone", 'dev-a', 'yes', '2026-04-10 21:00'],
      ['2026-04-10', "Ana's phone", 'dev-a', 'no', '2026-04-10 22:00'],
    ]);
    expect(lines[4]).toContain(',500.00,3240.00,3740.00,3720.00,-20.00,,no,');
  });
});
