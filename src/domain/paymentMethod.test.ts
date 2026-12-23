import { describe, expect, it } from 'vitest';
import { ordersCsv } from './csv.ts';
import { cashlessFor, closeIsStale, createDayClose, expectedSalesFor, lateSinceClose } from './dayClose.ts';
import { createOrder, isAllowedOrderChange } from './order.ts';
import { markPaid, payGroup, saveConfirmation } from './payment.ts';
import { paymentMethodOf } from './paymentMethod.ts';
import { collectedByMethod } from './reports.ts';
import { buildSlip, renderSlipText, slipToText } from './slip.ts';
import { isOrder, isPaymentGroup } from './backup.ts';
import { makeOrder } from './testing/fixtures.ts';
import type { PaymentMethod } from './types.ts';

const now = '2026-04-10T04:00:00.000Z';
let n = 0;
const ctx = { now, newId: () => `m-${++n}` };
const base = { deviceId: 'device-a', staffName: 'Ana', businessId: 'grumpys', lines: [{ productName: 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' as const }] };
const sale = (paymentMethod?: PaymentMethod) => createOrder({ ...base, ...(paymentMethod ? { paymentMethod } : {}) }, ctx).order;
const owed = () => createOrder({ ...base, payLater: true, customerLabel: 'Ate Joy' }, ctx).order;

describe('payment method on an order', () => {
  it('[F10-03] GCash and Maya are stored; cash and old sales have no field and read as cash; unpaid has none', () => {
    expect(sale('gcash').paymentMethod).toBe('gcash');
    expect(sale('cash')).not.toHaveProperty('paymentMethod');
    expect(paymentMethodOf(sale())).toBe('cash');
    expect(paymentMethodOf(makeOrder())).toBe('cash');
    expect(paymentMethodOf(owed())).toBeUndefined();
  });

  it('[F10-02] no cash with GCash or Maya, and no method on a pay-later order', () => {
    expect(() => createOrder({ ...base, paymentMethod: 'gcash', cashReceivedCentavos: 20_000 }, ctx)).toThrow('cash is only for cash payments');
    expect(() => markPaid(owed(), { method: 'maya', cashCentavos: 20_000, now })).toThrow('cash is only');
    expect(() => payGroup([owed()], { method: 'maya', cash: 20_000, now, newId: ctx.newId })).toThrow('cash is only');
    expect(() => createOrder({ ...base, payLater: true, customerLabel: 'A', paymentMethod: 'gcash' }, ctx)).toThrow('isn’t paid yet');
  });

  it('[F10-03] Mark paid and Pay all store the method, Pay all on the group too', () => {
    expect(markPaid(owed(), { method: 'maya', now })).toMatchObject({ paymentStatus: 'paid', paymentMethod: 'maya' });
    const paid = payGroup([owed(), owed()], { method: 'gcash', now, newId: ctx.newId });
    expect(paid.groups[0]).toMatchObject({ paymentMethod: 'gcash', totalCentavos: 21_800 });
    expect(paid.groups[0]).not.toHaveProperty('cashReceivedCentavos');
    expect(paid.orders.map((o) => o.paymentMethod)).toEqual(['gcash', 'gcash']);
  });

  it('[F10-04] a paid order keeps its method; an unpaid one may get it by being paid', () => {
    const paid = sale('gcash');
    expect(isAllowedOrderChange(paid, { ...paid, paymentMethod: 'maya' })).toBe(false);
    const { paymentMethod: _m, ...cash } = paid;
    expect(isAllowedOrderChange(paid, cash)).toBe(false);
    const open = owed();
    expect(isAllowedOrderChange(open, markPaid(open, { method: 'gcash', now }))).toBe(true);
  });

  it('[F10-03] backups: known methods and missing ones pass, anything else is refused', () => {
    expect(isOrder(sale('maya'))).toBe(true);
    expect(isOrder(makeOrder())).toBe(true);
    expect(isOrder({ ...sale(), paymentMethod: 'card' })).toBe(false);
    const [group] = payGroup([owed()], { method: 'gcash', now, newId: ctx.newId }).groups;
    expect(isPaymentGroup(group)).toBe(true);
    expect(isPaymentGroup({ ...group, paymentMethod: 1 })).toBe(false);
  });
});

describe('the cash box', () => {
  const day = '2026-04-10';
  const close = (orders: ReturnType<typeof sale>[]) =>
    createDayClose({ deviceId: 'device-a', staffName: 'Ana', businessId: 'grumpys', businessDate: day, startingCashCentavos: 50_000, countedCashCentavos: 60_900 }, orders, { ...ctx, today: day });

  it('[F10-05] expected cash counts cash only; GCash and Maya are listed apart', () => {
    const orders = [sale(), { ...sale('gcash'), netCentavos: 7900 }, { ...sale('gcash'), voided: true }, sale('maya')];
    expect(expectedSalesFor(orders, 'device-a', day, 'grumpys')).toEqual({ salesCentavos: 10_900, orderCount: 1 });
    expect(close(orders)).toMatchObject({ expectedCashCentavos: 60_900, varianceCentavos: 0 });
    expect(cashlessFor(orders, 'device-a', day, 'grumpys')).toEqual([
      { method: 'gcash', totalCentavos: 7900, count: 1 },
      { method: 'maya', totalCentavos: 10_900, count: 1 },
    ]);
    expect(cashlessFor(orders, 'device-b', day, 'grumpys')).toEqual([]);
  });

  it('[F10-06] a GCash sale after the close leaves it as it was; a cash one does not', () => {
    const orders = [sale()];
    const c = close(orders);
    const after = '2026-04-10T05:00:00.000Z';
    const gcash = { ...sale('gcash'), createdAt: after, paidAt: after, enteredAt: after };
    expect(closeIsStale(c, [...orders, gcash])).toBe(false);
    expect(lateSinceClose(c, [...orders, gcash]).count).toBe(0);
    const { paymentMethod: _m, ...cash } = gcash;
    expect(closeIsStale(c, [...orders, cash])).toBe(true);
    expect(lateSinceClose(c, [...orders, cash]).count).toBe(1);
  });
});

describe('showing the method', () => {
  it('[F10-07] collected per method, for one business or all', () => {
    const range = { fromKey: '2026-04-10', toKey: '2026-04-10' };
    const orders = [sale(), sale('gcash'), { ...sale('gcash'), businessId: 'stall' }, { ...sale('maya'), voided: true }, owed()];
    expect(collectedByMethod(orders, range)).toEqual([{ method: 'cash', totalCentavos: 10_900 }, { method: 'gcash', totalCentavos: 21_800 }]);
    expect(collectedByMethod(orders, range, 'stall')).toEqual([{ method: 'gcash', totalCentavos: 10_900 }]);
  });

  it('[F10-08] confirmation and slips name GCash; a cash slip says nothing new', () => {
    const o = sale('gcash');
    expect(saveConfirmation(o)).toBe('Saved · Paid · GCash · ₱109.00');
    expect(buildSlip(o, [], "Grumpy's").paidBy).toBe('Paid by GCash');
    expect(slipToText(buildSlip(o, [], "Grumpy's"))).toContain('Paid by GCash');
    expect(renderSlipText(o, [], { fullName: "Grumpy's" }).map((l) => l.text)).toContain('Paid by GCash');
    expect(buildSlip(sale(), [], "Grumpy's")).not.toHaveProperty('paidBy');
    expect(buildSlip(owed(), [], "Grumpy's")).not.toHaveProperty('paidBy');
  });

  it('[F10-09] orders CSV: payment_method is the last-but-one column, empty while unpaid', () => {
    const rows = ordersCsv([sale('gcash'), sale(), owed()], { fromKey: '2026-04-10', toKey: '2026-04-10' }).trim().split('\r\n').map((r) => r.split(','));
    expect(rows.map((r) => r.at(-2))).toEqual(['payment_method', 'gcash', 'cash', '']);
  });
});
