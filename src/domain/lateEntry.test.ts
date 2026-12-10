import { describe, expect, it } from 'vitest';
import { buildBackup, isOrder, parseBackup } from './backup.ts';
import { ORDERS_HEADER, ordersCsv } from './csv.ts';
import { LATE_ENTRY_MAX_DAYS } from './constants.ts';
import { closeIsStale, createDayClose, currentClose, expectedSalesFor, lateSinceClose, lateSinceCloseText } from './dayClose.ts';
import {
  checkSaleTime,
  defaultSaleTime,
  earliestSaleDay,
  isLateEntry,
  lateEntriesText,
  lateEntryCount,
  saleDayKeys,
  saleQuarterNote,
  saleTimeOn,
} from './lateEntry.ts';
import { createOrder, isAllowedItemChange, isAllowedOrderChange, OrderError, voidOrder, type CartLine } from './order.ts';
import { markPaid } from './payment.ts';
import { groupOrdersByDay, moneyFlow } from './reports.ts';
import { renderSlipText, slipToText, buildSlip } from './slip.ts';
import { makeDayClose, makeItem, makeOrder } from './testing/fixtures.ts';
import { manilaDateTime } from './time.ts';
import type { Order } from './types.ts';

// Worked examples (specs/v4 F9): now is Dec 10, 9:14 AM Manila.
const NOW = '2026-12-10T01:14:00.000Z';
const DEC9_630PM = '2026-12-09T10:30:00.000Z';
const day = (key: string) => ({ fromKey: key, toKey: key });

const ids = () => {
  let n = 0;
  return () => `id-${++n}`;
};
const line = (productName: string, unitPriceCentavos: number): CartLine => ({ productName, unitPriceCentavos, qty: 1, discountType: 'none' });
const base = { deviceId: 'dev-a', staffName: "Ana's phone", businessId: 'grumpys' };

describe('checkSaleTime (F9-02)', () => {
  it('[F9-02] allows yesterday, earlier today and the 14th Manila day back', () => {
    expect(checkSaleTime(DEC9_630PM, NOW)).toEqual({ ok: true });
    expect(checkSaleTime('2026-12-10T00:00:00Z', NOW)).toEqual({ ok: true }); // 8 AM today
    expect(checkSaleTime('2026-11-25T16:00:00Z', NOW)).toEqual({ ok: true }); // Nov 26, 12:00 AM Manila
    expect(checkSaleTime(NOW, NOW)).toEqual({ ok: true }); // exactly now
  });

  it('[F9-02] refuses a future time and anything before the 14th day back', () => {
    expect(checkSaleTime('2026-12-10T02:00:00Z', NOW)).toMatchObject({ ok: false, reason: 'future', message: 'Sale time can’t be in the future' });
    expect(checkSaleTime('2026-11-25T15:59:00Z', NOW)).toMatchObject({ ok: false, reason: 'tooOld' }); // Nov 25, 11:59 PM Manila
    expect(checkSaleTime('not a time', NOW)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('[F9-02] counts days in Manila, not UTC, and accepts a Date for now', () => {
    // 11:30 PM Dec 10 Manila is still Dec 10 there: the limit stays Nov 26.
    const lateNight = new Date('2026-12-10T15:30:00Z');
    expect(earliestSaleDay(lateNight)).toBe('2026-11-26');
    expect(checkSaleTime('2026-11-25T16:00:00Z', lateNight).ok).toBe(true);
    // 12:30 AM Dec 11 Manila: the limit moves to Nov 27.
    expect(earliestSaleDay('2026-12-10T16:30:00Z')).toBe('2026-11-27');
    expect(checkSaleTime('2026-11-25T16:00:00Z', '2026-12-10T16:30:00Z').ok).toBe(false);
  });

  it('[F9-01] the sheet offers today and the 14 Manila days before it', () => {
    const keys = saleDayKeys(NOW);
    expect(keys).toHaveLength(LATE_ENTRY_MAX_DAYS + 1);
    expect(keys[0]).toBe('2026-12-10');
    expect(keys[1]).toBe('2026-12-09');
    expect(keys.at(-1)).toBe('2026-11-26');
  });
});

describe('sale time from the sheet (F9-01)', () => {
  it('[F9-01] a day and time become a UTC instant in Manila time', () => {
    expect(saleTimeOn('2026-12-09', '18:30')).toBe(DEC9_630PM);
    expect(saleTimeOn('2026-12-09', '00:00')).toBe('2026-12-08T16:00:00.000Z');
    expect(() => saleTimeOn('2026-12-09', '24:00')).toThrow(RangeError);
    expect(() => saleTimeOn('2026-12-09', '6:30 PM')).toThrow(RangeError);
    expect(() => saleTimeOn('Dec 9', '18:30')).toThrow(RangeError);
  });

  it('[F9-01] the time defaults to 12:00 PM for a past day and the current minute for today', () => {
    expect(defaultSaleTime('2026-12-09', NOW)).toBe('2026-12-09T04:00:00.000Z');
    expect(defaultSaleTime('2026-12-10', '2026-12-10T01:14:37.512Z')).toBe(NOW);
    expect(checkSaleTime(defaultSaleTime('2026-12-10', '2026-12-10T01:14:37.512Z'), '2026-12-10T01:14:37.512Z').ok).toBe(true);
  });
});

describe('createOrder with a sale time (F9-03, F9-04)', () => {
  it('[F9-03][F9-04] a forgotten paid sale counts on the day it happened', () => {
    const { order, items } = createOrder({ ...base, lines: [line('Beef Tapa', 10_900)], saleTime: DEC9_630PM, cashReceivedCentavos: 10_900 }, { now: NOW, newId: ids() });
    expect(order).toMatchObject({ createdAt: DEC9_630PM, paidAt: DEC9_630PM, enteredAt: NOW, updatedAt: NOW, paymentStatus: 'paid' });
    expect(items[0]).toMatchObject({ createdAt: DEC9_630PM, updatedAt: NOW });
    expect(manilaDateTime(order.createdAt)).toBe('2026-12-09 18:30');
    expect(isLateEntry(order)).toBe(true);

    // Worked example: Dec 9 Sold and Collected +10900; Dec 10 unchanged.
    expect(moneyFlow([order], day('2026-12-09'), 'grumpys')).toMatchObject({ soldCentavos: 10_900, collectedCentavos: 10_900 });
    expect(moneyFlow([order], day('2026-12-10'), 'grumpys')).toMatchObject({ soldCentavos: 0, collectedCentavos: 0 });
  });

  it('[F9-04] a late pay-later sale counts as sold on its day and collected when paid', () => {
    const { order } = createOrder({ ...base, lines: [line('Okinawa', 6900)], customerLabel: 'Kuya Ben', payLater: true, saleTime: '2026-12-09T04:00:00Z' }, { now: NOW, newId: ids() });
    expect(order.paymentStatus).toBe('unpaid');
    expect(order).not.toHaveProperty('paidAt');
    expect(order.enteredAt).toBe(NOW);

    const paidAt = '2026-12-10T05:00:00.000Z';
    const paid = markPaid(order, { now: paidAt });
    expect(isAllowedOrderChange(order, paid)).toBe(true);
    expect(paid).toMatchObject({ paidAt, createdAt: order.createdAt, enteredAt: NOW });
    expect(moneyFlow([paid], day('2026-12-09'))).toMatchObject({ soldCentavos: 6900, collectedCentavos: 0 });
    expect(moneyFlow([paid], day('2026-12-10'))).toMatchObject({ soldCentavos: 0, collectedCentavos: 6900 });
  });

  it('[F9-05] a sale made now has no enteredAt', () => {
    const { order } = createOrder({ ...base, lines: [line('Beef Tapa', 10_900)] }, { now: NOW, newId: ids() });
    expect(order.createdAt).toBe(NOW);
    expect(order).not.toHaveProperty('enteredAt');
    expect(isLateEntry(order)).toBe(false);
  });

  it('[F9-02] refuses a sale time in the future or too far back', () => {
    const save = (saleTime: string) => () => createOrder({ ...base, lines: [line('Beef Tapa', 10_900)], saleTime }, { now: NOW, newId: ids() });
    expect(save('2026-12-10T02:00:00Z')).toThrow(OrderError);
    expect(save('2026-12-10T02:00:00Z')).toThrow('Sale time can’t be in the future');
    expect(save('2026-11-25T15:59:00Z')).toThrow(OrderError);
  });

  it('[F9-03] stores the sale time in canonical ISO form', () => {
    const { order } = createOrder({ ...base, lines: [line('Beef Tapa', 10_900)], saleTime: '2026-12-09T18:30:00+08:00' }, { now: NOW, newId: ids() });
    expect(order.createdAt).toBe(DEC9_630PM);
  });
});

describe('sale time is locked after saving (F9-06)', () => {
  const late = makeOrder({ createdAt: DEC9_630PM, enteredAt: NOW });

  it('[F9-06] createdAt and enteredAt can’t change on a paid order', () => {
    expect(isAllowedOrderChange(late, { ...late, createdAt: '2026-12-09T11:00:00.000Z' })).toBe(false);
    expect(isAllowedOrderChange(late, { ...late, enteredAt: '2026-12-10T02:00:00.000Z' })).toBe(false);
    const { enteredAt: _, ...withoutEnteredAt } = late;
    expect(isAllowedOrderChange(late, withoutEnteredAt)).toBe(false);
    expect(isAllowedOrderChange(makeOrder({ id: late.id }), { ...makeOrder({ id: late.id }), enteredAt: NOW })).toBe(false);
  });

  it('[F9-06] createdAt and enteredAt can’t change on an unpaid order either', () => {
    const unpaid = makeOrder({ createdAt: DEC9_630PM, enteredAt: NOW, paymentStatus: 'unpaid', customerLabel: 'Kuya Ben' });
    delete (unpaid as Partial<typeof unpaid>).paidAt;
    expect(isAllowedOrderChange(unpaid, { ...unpaid, createdAt: '2026-12-08T10:30:00.000Z', updatedAt: '2026-12-10T03:00:00.000Z' })).toBe(false);
    expect(isAllowedOrderChange(unpaid, { ...unpaid, enteredAt: '2026-12-10T03:00:00.000Z' })).toBe(false);
    expect(isAllowedOrderChange(unpaid, { ...unpaid, customerLabel: 'Kuya Benjie', updatedAt: '2026-12-10T03:00:00.000Z' })).toBe(true);
  });

  it('[F9-06][F9-07] a wrong sale time is fixed by voiding; the void keeps both times', () => {
    const voided = voidOrder(late, 'Mistake', '2026-12-10T03:00:00.000Z');
    expect(isAllowedOrderChange(late, voided)).toBe(true);
    expect(voided).toMatchObject({ createdAt: DEC9_630PM, enteredAt: NOW });
  });

  it('[F9-06] a late entry’s items keep their createdAt', () => {
    const { order, items } = createOrder({ ...base, lines: [line('Okinawa', 6900)], customerLabel: 'Kuya Ben', payLater: true, saleTime: DEC9_630PM }, { now: NOW, newId: ids() });
    const item = items[0]!;
    expect(isAllowedItemChange(item, { ...item, createdAt: NOW }, order.paymentStatus === 'unpaid')).toBe(false);
  });
});

describe('lateSinceClose (F9-09)', () => {
  const close = makeDayClose({
    id: 'close-dec9',
    deviceId: 'dev-a',
    businessId: 'grumpys',
    businessDate: '2026-12-09',
    expectedSalesCentavos: 38_000,
    expectedCashCentavos: 38_000,
    createdAt: '2026-12-09T13:00:00.000Z', // Dec 9, 9:00 PM Manila
  });
  const dayOrders = [makeOrder({ id: 'o-day', deviceId: 'dev-a', businessId: 'grumpys', createdAt: '2026-12-09T05:00:00.000Z', netCentavos: 38_000, grossCentavos: 38_000 })];
  const lateTapa = makeOrder({ id: 'o-late', deviceId: 'dev-a', businessId: 'grumpys', createdAt: DEC9_630PM, enteredAt: NOW, netCentavos: 10_900, grossCentavos: 10_900 });

  it('[F9-09] a paid late entry saved after the close is one late sale; a new close counts it', () => {
    expect(lateSinceClose(close, dayOrders)).toEqual({ count: 0, totalCentavos: 0 });
    const orders = [...dayOrders, lateTapa];
    expect(lateSinceClose(close, orders)).toEqual({ count: 1, totalCentavos: 10_900 });
    expect(lateSinceCloseText(1)).toBe('Closed before 1 late sale');
    expect(lateSinceCloseText(2)).toBe('Closed before 2 late sales');
    expect(closeIsStale(close, orders)).toBe(true);

    const reclose = createDayClose(
      { businessId: 'grumpys', deviceId: 'dev-a', staffName: "Ana's phone", businessDate: '2026-12-09', startingCashCentavos: 1000, countedCashCentavos: 49_900, supersedesId: close.id },
      orders,
      { now: '2026-12-10T02:00:00.000Z', newId: () => 'close-dec9-again', today: '2026-12-10' },
    );
    expect(reclose).toMatchObject({ expectedSalesCentavos: 48_900, expectedCashCentavos: 49_900 });
    expect(currentClose([close, reclose], 'dev-a', '2026-12-09', 'grumpys')).toBe(reclose);
    expect(lateSinceClose(reclose, orders)).toEqual({ count: 0, totalCentavos: 0 });
  });

  it('[F9-09] ignores voided, unpaid, other phones, other businesses, other days and late entries saved before the close', () => {
    const { paidAt: _paid, ...unpaidBase } = lateTapa;
    const unpaid = { ...unpaidBase, id: 'o-unpaid', paymentStatus: 'unpaid' as const };
    const { enteredAt: _entered, ...madeNow } = lateTapa;
    const others = [
      { ...lateTapa, id: 'o-void', voided: true, voidReason: 'Mistake', voidedAt: NOW },
      unpaid,
      { ...lateTapa, id: 'o-phone-b', deviceId: 'dev-b' },
      { ...lateTapa, id: 'o-stall', businessId: 'stall' },
      { ...lateTapa, id: 'o-dec8', createdAt: '2026-12-08T10:30:00.000Z', paidAt: '2026-12-08T10:30:00.000Z' },
      { ...lateTapa, id: 'o-before', enteredAt: '2026-12-09T12:00:00.000Z' },
      { ...madeNow, id: 'o-now-sale' },
    ];
    expect(lateSinceClose(close, others)).toEqual({ count: 0, totalCentavos: 0 });
    // The expected-cash rule is unchanged: a late entry counts like any sale paid that day.
    expect(expectedSalesFor([lateTapa], 'dev-a', '2026-12-09', 'grumpys').salesCentavos).toBe(10_900);
  });
});

describe('quarter note (F9-13)', () => {
  it('[F9-13] a sale time in an earlier quarter says which quarter it counts in', () => {
    expect(saleQuarterNote('2026-12-31T04:00:00Z', '2027-01-02T02:00:00Z')).toBe('This sale counts in Q4 2026');
    expect(saleQuarterNote('2026-09-30T04:00:00Z', '2026-10-01T02:00:00Z')).toBe('This sale counts in Q3 2026');
  });

  it('[F9-13] no note in the same quarter, and quarters are Manila quarters', () => {
    expect(saleQuarterNote(DEC9_630PM, NOW)).toBeUndefined();
    // Dec 31, 4:30 PM UTC is already Jan 1 in Manila: same quarter as Jan 2.
    expect(saleQuarterNote('2026-12-31T16:30:00Z', '2027-01-02T02:00:00Z')).toBeUndefined();
  });
});

describe('backup carries enteredAt (F9-14)', () => {
  const late = makeOrder({ id: 'o-late', createdAt: DEC9_630PM, enteredAt: NOW });
  // Imported totals must match their items (checkOrderTotals).
  const itemFor = (orderId: string) => makeItem({ orderId, unitPriceCentavos: 10_000, lineTotalCentavos: 10_000 });
  const backupWith = (orders: Partial<Order>[]) =>
    JSON.stringify({ ...buildBackup({ deviceId: 'd', staffName: 'S', products: [], orders: [], orderItems: [] }, NOW), orders, orderItems: orders.map((o) => itemFor(o.id ?? '')) });

  it('[F9-14] a late entry round-trips in a backup', () => {
    const b = buildBackup({ deviceId: 'd', staffName: 'S', products: [], orders: [late], orderItems: [itemFor('o-late')] }, NOW);
    expect(parseBackup(JSON.stringify(b))).toMatchObject({ ok: true, backup: { orders: [{ id: 'o-late', createdAt: DEC9_630PM, enteredAt: NOW }] } });
  });

  it('[F9-14] an order without enteredAt imports unchanged', () => {
    const plain = makeOrder({ id: 'o-plain' });
    const parsed = parseBackup(backupWith([plain]));
    expect(parsed).toMatchObject({ ok: true });
    expect(parsed.ok && parsed.backup.orders[0]).toEqual(plain);
  });

  it('[F9-14] normalizes enteredAt to canonical ISO', () => {
    const parsed = parseBackup(backupWith([{ ...late, enteredAt: '2026-12-10T09:14:00+08:00' }]));
    expect(parsed.ok && parsed.backup.orders[0]?.enteredAt).toBe(NOW);
  });

  it('[F9-14] refuses an invalid enteredAt or one before the sale time', () => {
    expect(isOrder(late)).toBe(true);
    expect(isOrder({ ...late, enteredAt: DEC9_630PM })).toBe(true); // equal is fine
    expect(isOrder({ ...late, enteredAt: 'yesterday' })).toBe(false);
    expect(isOrder({ ...late, enteredAt: 42 })).toBe(false);
    expect(isOrder({ ...late, enteredAt: '2026-12-09T10:29:00.000Z' })).toBe(false);
    expect(parseBackup(backupWith([{ ...late, enteredAt: '2026-12-09T10:29:00.000Z' }]))).toMatchObject({ ok: false, error: expect.stringMatching(/orders #1/) });
  });
});

describe('showing late entries (F9-10 – F9-12)', () => {
  const late = makeOrder({ id: 'o-late', businessId: 'grumpys', createdAt: DEC9_630PM, enteredAt: NOW });
  const now9 = makeOrder({ id: 'o-dec9', businessId: 'grumpys', createdAt: '2026-12-09T05:00:00.000Z' });

  it('[F9-12] the orders CSV has entered_at after paid_at, empty unless a late entry', () => {
    const rows = ordersCsv([late, now9], day('2026-12-09')).replace(/^\uFEFF/, '').trim().split('\r\n').map((r) => r.split(','));
    const at = ORDERS_HEADER.indexOf('entered_at');
    expect(at).toBe(ORDERS_HEADER.indexOf('paid_at') + 1);
    expect(rows[0]![at]).toBe('entered_at');
    expect(rows.find((r) => r[0] === 'o-late')![at]).toBe('2026-12-10 09:14');
    expect(rows.find((r) => r[0] === 'o-late')![1]).toBe('2026-12-09 18:30'); // date is the sale time
    expect(rows.find((r) => r[0] === 'o-dec9')![at]).toBe('');
  });

  it('[F9-11] counts the late entries sold in the period, not voided ones, by business', () => {
    const voided = { ...late, id: 'o-void', voided: true };
    const stall = { ...late, id: 'o-stall', businessId: 'stall' };
    const orders = [late, now9, voided, stall];
    expect(lateEntryCount(orders, day('2026-12-09'))).toBe(2);
    expect(lateEntryCount(orders, day('2026-12-09'), 'grumpys')).toBe(1);
    expect(lateEntryCount(orders, day('2026-12-10'))).toBe(0); // counts on the sale day, not the entry day
    expect(lateEntriesText(1)).toBe('Includes 1 late entry');
    expect(lateEntriesText(2)).toBe('Includes 2 late entries');
  });

  it('[F9-10] History lists late entries on their sale day; at the same sale time, by when they were entered', () => {
    const first = { ...late, id: 'o-first', enteredAt: '2026-12-10T01:00:00.000Z' };
    const groups = groupOrdersByDay([first, now9, late]);
    expect(groups.map((g) => g.dateKey)).toEqual(['2026-12-09']);
    expect(groups[0]!.orders.map((o) => o.id)).toEqual(['o-late', 'o-first', 'o-dec9']);
  });

  it('[F9-10] the printed slip and the slip text show the sale time, with no late-entry line', () => {
    const { order, items } = createOrder({ ...base, lines: [line('Beef Tapa', 10_900)], saleTime: DEC9_630PM }, { now: NOW, newId: ids() });
    const printed = renderSlipText(order, items, { fullName: "Grumpy's" }).map((l) => l.text).join('\n');
    const text = slipToText(buildSlip(order, items, "Grumpy's"));
    for (const out of [printed, text]) {
      expect(out).toContain('2026-12-09 18:30');
      expect(out).not.toMatch(/late|entered|2026-12-10/i);
    }
  });
});
