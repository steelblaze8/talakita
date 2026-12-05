import { describe, expect, it } from 'vitest';
import { needsBackupReminder } from './reminders.ts';
import { dailySummary, groupOrdersByDay, itemsSummary, listStaff, moneyFlow, moneyFlowByBusiness, recordedOnText, seniorPwdLog, summarizeSales } from './reports.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';
import type { Order } from './types.ts';

const day = '2026-04-10';
const at = (hhmmManila: string): string => {
  const [h, m] = hhmmManila.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(2026, 3, 10, h - 8, m)).toISOString();
};

describe('dailySummary (§6.6)', () => {
  const orders = [
    makeOrder({ id: 'a1', deviceId: 'dev-a', staffName: "Ana's phone", createdAt: at('08:00'), grossCentavos: 19_000, discountCentavos: 2400, netCentavos: 16_600 }),
    makeOrder({ id: 'a2', deviceId: 'dev-a', staffName: "Ana's phone", createdAt: at('12:00'), grossCentavos: 5000, netCentavos: 5000 }),
    makeOrder({ id: 'b1', deviceId: 'dev-b', staffName: "Ben's phone", createdAt: at('13:00'), grossCentavos: 7000, netCentavos: 7000 }),
    makeOrder({ id: 'v1', deviceId: 'dev-b', staffName: "Ben's phone", createdAt: at('14:00'), grossCentavos: 3500, netCentavos: 3500, voided: true }),
    // Manila 00:30 on Apr 11 — not today
    makeOrder({ id: 'x1', createdAt: '2026-04-10T16:30:00Z', grossCentavos: 99_900, netCentavos: 99_900 }),
  ];

  it('totals exclude voided orders, which are reported separately', () => {
    expect(dailySummary(orders, day)).toMatchObject({
      range: { fromKey: day, toKey: day },
      orderCount: 3,
      grossCentavos: 31_000,
      discountCentavos: 2400,
      netCentavos: 28_600,
      voidedCount: 1,
      voidedNetCentavos: 3500,
    });
  });

  it('breaks down per phone, sorted by name', () => {
    expect(dailySummary(orders, day).byStaff).toEqual([
      { deviceId: 'dev-a', staffName: "Ana's phone", orderCount: 2, grossCentavos: 24_000, discountCentavos: 2400, netCentavos: 21_600 },
      { deviceId: 'dev-b', staffName: "Ben's phone", orderCount: 1, grossCentavos: 7000, discountCentavos: 0, netCentavos: 7000 },
    ]);
  });

  it('labels a phone with its latest staff name after a rename', () => {
    const renamed = [
      makeOrder({ deviceId: 'dev-a', staffName: 'Old name', createdAt: at('08:00') }),
      makeOrder({ deviceId: 'dev-a', staffName: 'New name', createdAt: at('09:00') }),
      makeOrder({ deviceId: 'dev-a', staffName: 'Old name', createdAt: at('07:00') }),
    ];
    expect(dailySummary(renamed, day).byStaff).toMatchObject([{ staffName: 'New name', orderCount: 3 }]);
  });

  it('an empty day is all zeros', () => {
    expect(summarizeSales([], { fromKey: day, toKey: day })).toMatchObject({
      orderCount: 0,
      netCentavos: 0,
      voidedCount: 0,
      byStaff: [],
    });
  });
});

describe('seniorPwdLog', () => {
  const range = { fromKey: day, toKey: day };
  const withSenior = makeOrder({
    id: 'o-s',
    createdAt: at('12:00'),
    beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-1' }],
  });
  const plain = makeOrder({ id: 'o-p', createdAt: at('09:00') });
  const twoPeople = makeOrder({
    id: 'o-2',
    createdAt: at('10:00'),
    beneficiaries: [{ type: 'senior', name: 'A' }, { type: 'pwd', idNumber: 'PWD-9' }],
  });
  const voidedSenior = makeOrder({ id: 'o-v', createdAt: at('11:00'), voided: true });
  const items = [
    makeItem({ orderId: 'o-s', productName: 'Pancit', qty: 1, lineTotalCentavos: 12_000, discountType: 'senior', discountCentavos: 2400 }),
    makeItem({ orderId: 'o-s', productName: 'Iced tea', qty: 2, lineTotalCentavos: 7000 }),
    makeItem({ orderId: 'o-p', productName: 'Lomi', lineTotalCentavos: 9000 }),
    makeItem({ orderId: 'o-2', productName: 'Meal A', lineTotalCentavos: 9500, discountType: 'senior', discountCentavos: 1900 }),
    makeItem({ orderId: 'o-2', productName: 'Meal B', lineTotalCentavos: 8500, discountType: 'pwd', discountCentavos: 1700 }),
    makeItem({ orderId: 'o-v', productName: 'Meal', lineTotalCentavos: 9500, discountType: 'senior', discountCentavos: 1900 }),
  ];

  it('is empty when no order in the period has a discounted line', () => {
    expect(seniorPwdLog([plain], items, range)).toEqual([]);
    expect(seniorPwdLog([withSenior], items, { fromKey: '2026-04-11', toKey: '2026-04-11' })).toEqual([]);
  });

  it('lists only discounted lines, oldest first, excluding voided orders', () => {
    const rows = seniorPwdLog([withSenior, plain, twoPeople, voidedSenior], items, range);
    expect(rows.map((r) => r.orderId)).toEqual(['o-2', 'o-s']);
    expect(rows[1]).toEqual({
      orderId: 'o-s',
      businessId: 'stall',
      createdAt: withSenior.createdAt,
      types: ['senior'],
      names: ['Lola Nena'],
      idNumbers: ['SC-1'],
      items: ['Pancit ×1'],
      discountedGrossCentavos: 12_000,
      discountCentavos: 2400,
      netCentavos: 9600,
    });
    expect(rows[0]).toMatchObject({ types: ['pwd', 'senior'], names: ['A'], idNumbers: ['PWD-9'], discountCentavos: 3600 });
  });

  it('a sale from another phone with no details here says where they were recorded; ours never does', () => {
    const theirs = { ...withSenior, deviceId: 'dev-b', staffName: 'Ben', beneficiaries: [] };
    const ours = { ...withSenior, id: 'o-ours', deviceId: 'dev-a', beneficiaries: [] };
    const merged = { ...withSenior, id: 'o-merged', deviceId: 'dev-b' }; // details came in a backup file
    const all = [...items, ...[ours, merged].map((o) => ({ ...items[0]!, id: `i-${o.id}`, orderId: o.id }))];
    const rows = seniorPwdLog([theirs, ours, merged], all, range, 'dev-a');
    expect(rows.find((r) => r.orderId === 'o-s')).toMatchObject({ recordedOn: "Recorded on Ben's phone", names: [], idNumbers: [] });
    expect(rows.find((r) => r.orderId === 'o-ours')).not.toHaveProperty('recordedOn');
    expect(rows.find((r) => r.orderId === 'o-merged')).toMatchObject({ names: ['Lola Nena'] });
    expect(rows.find((r) => r.orderId === 'o-merged')).not.toHaveProperty('recordedOn');
    // Without a device id (older callers) nothing changes.
    expect(seniorPwdLog([theirs], items, range)[0]).not.toHaveProperty('recordedOn');
  });

  it('recordedOnText reads naturally for names that already say phone', () => {
    expect(recordedOnText('Ben')).toBe("Recorded on Ben's phone");
    expect(recordedOnText("Ana's phone")).toBe("Recorded on Ana's phone");
    expect(recordedOnText('  ')).toBe('Recorded on another phone');
  });

  it('handles an order with no items at all', () => {
    expect(seniorPwdLog([makeOrder({ createdAt: at('10:00') })], [], range)).toEqual([]);
  });
});

describe('history helpers', () => {
  const o = (id: string, createdAt: string, extra: Partial<Parameters<typeof makeOrder>[0]> = {}) =>
    makeOrder({ id, createdAt, netCentavos: 1000, grossCentavos: 1000, ...extra });

  it('groups by Manila day, newest day and order first, totals exclude voided', () => {
    const groups = groupOrdersByDay([
      o('a', '2026-04-09T02:00:00.000Z'),
      o('b', '2026-04-10T01:00:00.000Z'),
      o('c', '2026-04-10T03:00:00.000Z', { voided: true }),
      o('d', '2026-04-09T16:30:00.000Z'), // Apr 10 00:30 Manila
    ]);
    expect(groups.map((g) => [g.dateKey, g.orders.map((x) => x.id), g.netCentavos, g.orderCount, g.voidedCount])).toEqual([
      ['2026-04-10', ['c', 'b', 'd'], 2000, 2, 1],
      ['2026-04-09', ['a'], 1000, 1, 0],
    ]);
    expect(groupOrdersByDay([])).toEqual([]);
  });

  it('lists phones with their latest name', () => {
    expect(
      listStaff([
        o('1', '2026-04-10T01:00:00.000Z', { deviceId: 'b', staffName: 'Ben' }),
        o('2', '2026-04-10T01:00:00.000Z', { deviceId: 'a', staffName: 'Old Ana' }),
        o('3', '2026-04-10T02:00:00.000Z', { deviceId: 'a', staffName: 'Ana' }),
        o('4', '2026-04-10T00:00:00.000Z', { deviceId: 'a', staffName: 'Older' }),
      ]),
    ).toEqual([
      { deviceId: 'a', staffName: 'Ana' },
      { deviceId: 'b', staffName: 'Ben' },
    ]);
  });

  it('summarises items', () => {
    const it = (productName: string, qty = 1) => ({ productName, qty });
    expect(itemsSummary([it('Pancit', 2), it('Tea')])).toBe('Pancit ×2, Tea ×1');
    expect(itemsSummary([it('A'), it('B'), it('C'), it('D'), it('E')])).toBe('A ×1, B ×1, C ×1 +2 more');
    expect(itemsSummary([])).toBe('');
  });
});

describe('needsBackupReminder (§6.9)', () => {
  const now = '2026-04-10T10:00:00.000Z';
  it('reminds when never backed up or the value is unreadable', () => {
    expect(needsBackupReminder(undefined, now)).toBe(true);
    expect(needsBackupReminder('', now)).toBe(true);
    expect(needsBackupReminder('garbage', now)).toBe(true);
  });

  it('reminds only after more than 7 days', () => {
    expect(needsBackupReminder('2026-04-03T10:00:00.000Z', now)).toBe(false); // exactly 7 days
    expect(needsBackupReminder('2026-04-03T09:59:59.000Z', now)).toBe(true);
    expect(needsBackupReminder('2026-04-09T10:00:00.000Z', now)).toBe(false);
    // With cloud sync on: monthly.
    expect(needsBackupReminder('2026-03-12T10:00:00.000Z', now, 30)).toBe(false);
    expect(needsBackupReminder('2026-03-11T09:00:00.000Z', now, 30)).toBe(true);
  });
});

describe('Sold, Collected, Unpaid now (specs/v4 F5)', () => {
  // The F5-01 scenario at Grumpy's on Apr 10, plus a Food Stall order and noise that must not count.
  const g = (o: Parameters<typeof makeOrder>[0]) => makeOrder({ businessId: 'grumpys', ...o });
  const yesterday = '2026-04-09T03:00:00.000Z';
  const owe = (o: Order): Order => {
    const { paidAt: _p, ...rest } = o;
    return { ...rest, paymentStatus: 'unpaid' };
  };
  const orders = [
    g({ id: 'p1', createdAt: at('09:00'), netCentavos: 20_000, grossCentavos: 20_000 }),
    g({ id: 'p2', createdAt: at('10:00'), netCentavos: 10_000, grossCentavos: 10_000 }),
    owe(g({ id: 'u1', createdAt: at('11:00'), netCentavos: 12_000, grossCentavos: 12_000, customerLabel: 'Ate Joy' })),
    g({ id: 'y1', createdAt: yesterday, paidAt: at('15:00'), netCentavos: 8000, grossCentavos: 8000 }),
    g({ id: 'v1', createdAt: at('12:00'), netCentavos: 5000, voided: true }),
    makeOrder({ id: 's1', businessId: 'stall', createdAt: at('13:00'), netCentavos: 13_000, grossCentavos: 13_000 }),
    owe(makeOrder({ id: 's2', businessId: 'stall', createdAt: yesterday, netCentavos: 9000 })),
  ];
  const range = { fromKey: day, toKey: day };

  it('[F5-01] worked example: Grumpy’s today shows Sold ₱420.00, Collected ₱380.00, Unpaid now ₱120.00', () => {
    expect(moneyFlow(orders, range, 'grumpys')).toEqual({
      soldCentavos: 42_000,
      soldCount: 3,
      collectedCentavos: 38_000,
      collectedCount: 3,
      unpaidCentavos: 12_000,
      unpaidCount: 1,
    });
  });

  it('[F5-01][F5-02] per business plus an All total; summaries filter by business', () => {
    const rows = moneyFlowByBusiness(orders, range, ['grumpys', 'stall']);
    expect(rows.map((r) => [r.businessId, r.soldCentavos, r.collectedCentavos, r.unpaidCentavos])).toEqual([
      ['grumpys', 42_000, 38_000, 12_000],
      ['stall', 13_000, 13_000, 9000],
      [null, 55_000, 51_000, 21_000],
    ]);
    expect(summarizeSales(orders, range, 'grumpys')).toMatchObject({ orderCount: 3, netCentavos: 42_000, voidedCount: 1 });
    expect(summarizeSales(orders, range)).toMatchObject({ orderCount: 4, netCentavos: 55_000 });
  });
});
