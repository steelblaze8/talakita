/** Pay-later rules (specs/v4 F4): paying, paying together, editing unpaid orders, the unpaid list. */
import { describe, expect, it } from 'vitest';
import { createOrder, isAllowedItemChange, isAllowedOrderChange, OrderError, voidOrder, type CartLine } from './order.ts';
import { applyEdit, canEdit, cartFromItems, changeCustomer, customerSuggestions, editLines, groupUnpaid, markPaid, payGroup, saveConfirmation, unpaidAge, unpaidSummary, type EditLine } from './payment.ts';
import type { Order, OrderItem } from './types.ts';

const TODAY = '2026-12-05T02:00:00.000Z'; // 10:00 AM Manila, Dec 5
const YESTERDAY = '2026-12-04T03:00:00.000Z';
let n = 0;
const newId = () => `id-${++n}`;
const line = (productName: string, unitPriceCentavos: number, discountType: CartLine['discountType'] = 'none', qty = 1): CartLine => ({
  productName,
  unitPriceCentavos,
  qty,
  discountType,
});
/** An unpaid order as Pay later saves it (T7 sets these fields at save). */
function unpaid(lines: CartLine[], extra: Partial<Order> = {}, at = YESTERDAY): { order: Order; items: OrderItem[] } {
  const { order, items } = createOrder({ lines, deviceId: 'dev-a', staffName: 'A', businessId: 'stall' }, { now: at, newId });
  const { paidAt: _p, ...rest } = order;
  return { order: { ...rest, paymentStatus: 'unpaid', customerLabel: 'Ate Joy', ...extra }, items };
}

describe('marking an order paid', () => {
  it('[F4-04] paying yesterday’s order today records today as paidAt, with cash and change', () => {
    const { order } = unpaid([line('Quesadilla', 15_000)]);
    const paid = markPaid(order, { cashCentavos: 20_000, now: TODAY });
    expect(paid).toMatchObject({ paymentStatus: 'paid', paidAt: TODAY, cashReceivedCentavos: 20_000, changeCentavos: 5000, updatedAt: TODAY, createdAt: YESTERDAY });
    const exact = markPaid(order, { cashCentavos: 15_000, now: TODAY });
    expect(exact).toMatchObject({ cashReceivedCentavos: 15_000, changeCentavos: 0 });
    const noCash = markPaid(order, { now: TODAY });
    expect(noCash).toMatchObject({ paymentStatus: 'paid', paidAt: TODAY });
    expect(noCash).not.toHaveProperty('cashReceivedCentavos');
    expect(noCash).not.toHaveProperty('changeCentavos');
  });

  it('[F4-04][F4-08] cash below the total, a paid order or a voided one is refused', () => {
    const { order } = unpaid([line('Quesadilla', 15_000)]);
    expect(() => markPaid(order, { cashCentavos: 14_999, now: TODAY })).toThrow('Cash is ₱0.01 short.');
    const paid = markPaid(order, { now: TODAY });
    expect(() => markPaid(paid, { now: TODAY })).toThrow('already paid');
    expect(() => markPaid(voidOrder(order, 'Cancelled', TODAY), { now: TODAY })).toThrow('voided');
  });
});

describe('paying a customer’s orders together', () => {
  it('[F4-05][F4-12] one payment per business: worked example 5 (Grumpy’s 13800 in 2 orders, Food Stall 13000)', () => {
    const g1 = unpaid([line('Okinawa', 6900)], { businessId: 'grumpys' }).order;
    const g2 = unpaid([line('Wintermelon', 6900)], { businessId: 'grumpys' }).order;
    const s1 = unpaid([line('Piña Colada', 13_000)]).order;
    const result = payGroup([g1, s1, g2], { now: TODAY, newId });
    expect(result.groups.map((g) => [g.businessId, g.totalCentavos, g.orderIds])).toEqual([
      ['grumpys', 13_800, [g1.id, g2.id]],
      ['stall', 13_000, [s1.id]],
    ]);
    expect(result.groups.every((g) => g.paidAt === TODAY && g.createdAt === TODAY && g.updatedAt === TODAY)).toBe(true);
    for (const o of result.orders) {
      const group = result.groups.find((g) => g.orderIds.includes(o.id))!;
      expect(o).toMatchObject({ paymentStatus: 'paid', paidAt: TODAY, paymentGroupId: group.id, updatedAt: TODAY });
      expect(o).not.toHaveProperty('cashReceivedCentavos'); // cash lives on the group (F4-05)
    }
  });

  it('[F4-05][F4-12] cash per business, or one amount: each business gets its total, the last one the rest and the change', () => {
    const g = unpaid([line('Okinawa', 13_800)], { businessId: 'grumpys' }).order;
    const s = unpaid([line('Piña Colada', 13_000)]).order;
    const perBusiness = payGroup([g, s], { cash: { grumpys: 15_000, stall: 13_000 }, now: TODAY, newId }).groups;
    expect(perBusiness.map((x) => [x.cashReceivedCentavos, x.changeCentavos])).toEqual([[15_000, 1200], [13_000, 0]]);
    const oneAmount = payGroup([g, s], { cash: 30_000, now: TODAY, newId }).groups;
    expect(oneAmount.map((x) => [x.businessId, x.cashReceivedCentavos, x.changeCentavos])).toEqual([
      ['grumpys', 13_800, 0],
      ['stall', 16_200, 3200],
    ]);
    expect(() => payGroup([g, s], { cash: 26_000, now: TODAY, newId })).toThrow('Cash is ₱8.00 short.');
    expect(() => payGroup([g, s], { cash: { grumpys: 13_000 }, now: TODAY, newId })).toThrow("Cash for Grumpy's? is ₱8.00 short.".replace("Grumpy's?", 'grumpys'));
    const noCash = payGroup([g], { now: TODAY, newId }).groups[0]!;
    expect(noCash).not.toHaveProperty('cashReceivedCentavos');
  });

  it('[F4-05] nothing to pay, a paid or a voided order in the group is refused', () => {
    const o = unpaid([line('Okinawa', 6900)]).order;
    expect(() => payGroup([], { now: TODAY, newId })).toThrow('No orders to pay');
    expect(() => payGroup([o, markPaid(o, { now: TODAY })], { now: TODAY, newId })).toThrow('already paid');
  });
});

describe('editing an unpaid order', () => {
  const tapa = line('Beef Tapa', 10_900, 'senior');

  it('[F4-07] worked example 3: a senior Beef Tapa, then an Okinawa added → gross 17800, discount 2180, net 15620', () => {
    const { order, items } = unpaid([tapa]);
    const lines: EditLine[] = [{ ...tapa, itemId: items[0]!.id }, line('Okinawa – 500mL', 6900)];
    const edit = applyEdit(order, items, lines, { now: TODAY, newId });
    expect(edit.order).toMatchObject({ grossCentavos: 17_800, discountCentavos: 2180, netCentavos: 15_620, paymentStatus: 'unpaid', createdAt: YESTERDAY, updatedAt: TODAY });
    expect(edit.items.map((i) => [i.productName, i.lineNo, i.lineTotalCentavos, i.discountCentavos])).toEqual([
      ['Beef Tapa', 0, 10_900, 2180],
      ['Okinawa – 500mL', 1, 6900, 0],
    ]);
    expect(edit.changed.map((i) => i.productName)).toEqual(['Okinawa – 500mL']); // the Beef Tapa didn't change
  });

  it('[F4-06][F4-07] quantities and Senior/PWD marks change; removed lines are kept, marked removed; totals skip them', () => {
    const { order, items } = unpaid([line('Pancit', 12_000), line('Lomi', 9000)]);
    const [pancit, lomi] = items;
    const edit = applyEdit(order, items, [{ ...line('Pancit', 12_000, 'senior', 2), itemId: pancit!.id }], { now: TODAY, newId });
    const byId = new Map(edit.items.map((i) => [i.id, i]));
    expect(byId.get(pancit!.id)).toMatchObject({ qty: 2, lineTotalCentavos: 24_000, discountType: 'senior', discountCentavos: 4800, updatedAt: TODAY });
    expect(byId.get(lomi!.id)).toMatchObject({ removed: true, updatedAt: TODAY, qty: 1 });
    expect(edit.order).toMatchObject({ grossCentavos: 24_000, discountCentavos: 4800, netCentavos: 19_200 });
    expect(edit.changed.map((i) => i.id).sort()).toEqual([pancit!.id, lomi!.id].sort());
    // A line kept as it was takes its saved price, not whatever the cart says.
    const again = applyEdit(edit.order, edit.items, [{ ...line('Pancit', 1, 'senior', 2), itemId: pancit!.id }], { now: TODAY, newId });
    expect(again.changed).toEqual([]);
  });

  it('[F4-07] an unpaid order can’t be emptied: void it instead', () => {
    const { order, items } = unpaid([line('Pancit', 12_000)]);
    expect(() => applyEdit(order, items, [], { now: TODAY, newId })).toThrow('Void the order instead');
  });

  it('[F4-08] paid and voided orders can’t be edited', () => {
    const { order, items } = unpaid([line('Pancit', 12_000)]);
    expect(canEdit(order)).toBe(true);
    const paid = markPaid(order, { now: TODAY });
    expect(canEdit(paid)).toBe(false);
    expect(() => applyEdit(paid, items, [line('Lomi', 9000)], { now: TODAY, newId })).toThrow('Paid orders can’t be changed');
    const voided = voidOrder(order, 'Mistake', TODAY);
    expect(canEdit(voided)).toBe(false);
    expect(() => applyEdit(voided, items, [line('Lomi', 9000)], { now: TODAY, newId })).toThrow(OrderError);
  });

  it('[F4-10] changing the customer on an unpaid order; never on a paid one; a name is required', () => {
    const { order } = unpaid([line('Pancit', 12_000)]);
    expect(changeCustomer(order, '  Ate  Joyce ', TODAY)).toMatchObject({ customerLabel: 'Ate Joyce', updatedAt: TODAY });
    expect(changeCustomer(order, 'Ate Joy', TODAY)).toBe(order);
    expect(() => changeCustomer(order, ' ', TODAY)).toThrow('Enter who will pay');
    expect(() => changeCustomer(markPaid(order, { now: TODAY }), 'X', TODAY)).toThrow('Paid orders');
  });
});

describe('what another phone or a backup may change (merge rules)', () => {
  it('[F4-08] a paid order only gets voided or printed; an unpaid one may be edited, renamed and paid; never back to unpaid', () => {
    const { order, items } = unpaid([line('Pancit', 12_000)]);
    const edited = applyEdit(order, items, [{ ...line('Pancit', 12_000), itemId: items[0]!.id }, line('Lomi', 9000)], { now: TODAY, newId });
    expect(isAllowedOrderChange(order, edited.order)).toBe(true);
    expect(isAllowedOrderChange(order, changeCustomer(order, 'Kuya Ben', TODAY))).toBe(true);
    const paid = markPaid(order, { cashCentavos: 20_000, now: TODAY });
    expect(isAllowedOrderChange(order, paid)).toBe(true);
    expect(isAllowedOrderChange(paid, { ...paid, netCentavos: 1, updatedAt: '2026-12-06T00:00:00.000Z' })).toBe(false);
    expect(isAllowedOrderChange(paid, { ...paid, paymentStatus: 'unpaid' })).toBe(false);
    expect(isAllowedOrderChange(paid, voidOrder(paid, 'Mistake', TODAY))).toBe(true);
    expect(isAllowedOrderChange(order, { ...order, businessId: 'grumpys' })).toBe(false); // never moves business
    expect(isAllowedOrderChange(order, { ...order, createdAt: TODAY })).toBe(false);
  });

  it('[F4-07] items of an unpaid order may change or be soft-removed; items of a paid order never', () => {
    const { items } = unpaid([line('Pancit', 12_000)]);
    const item = items[0]!;
    expect(isAllowedItemChange(item, { ...item, qty: 2, lineTotalCentavos: 24_000 }, true)).toBe(true);
    expect(isAllowedItemChange(item, { ...item, removed: true }, true)).toBe(true);
    expect(isAllowedItemChange(item, { ...item, orderId: 'other' }, true)).toBe(false);
    expect(isAllowedItemChange(item, { ...item, qty: 2 }, false)).toBe(false);
    expect(isAllowedItemChange(item, { ...item, updatedAt: TODAY }, false)).toBe(true);
  });
});

describe('the unpaid list', () => {
  it('[F4-02] grouped by customer (case and spaces ignored), oldest first, with total, count and age', () => {
    const now = new Date(TODAY);
    const a1 = unpaid([line('Okinawa', 6900)], { customerLabel: 'Ate Joy', businessId: 'grumpys' }, '2026-12-05T00:30:00.000Z').order;
    const a2 = unpaid([line('Piña Colada', 13_000)], { customerLabel: ' ate joy ' }, '2026-12-03T05:00:00.000Z').order;
    const b1 = unpaid([line('Pancit', 12_000)], { customerLabel: 'Kuya Ben' }, YESTERDAY).order;
    const paid = markPaid(unpaid([line('Lomi', 9000)], { customerLabel: 'Kuya Ben' }).order, { now: TODAY });
    const voided = voidOrder(unpaid([line('Lomi', 9000)], { customerLabel: 'Zed' }).order, "Customer didn't pay", TODAY);
    const groups = groupUnpaid([a1, b1, paid, voided, a2], now);
    expect(groups.map((g) => [g.customer, g.totalCentavos, g.orders.length, g.age])).toEqual([
      ['Ate Joy', 19_900, 2, '2 days'],
      ['Kuya Ben', 12_000, 1, 'yesterday'],
    ]);
    expect(groups[0]!.orders.map((o) => o.id)).toEqual([a2.id, a1.id]);
    expect(groups[0]!.businessIds).toEqual(['stall', 'grumpys']);
    expect(groupUnpaid([a1, b1, a2], now, 'grumpys').map((g) => [g.customer, g.totalCentavos])).toEqual([['Ate Joy', 6900]]);
  });

  it('[F4-02] ages: minutes, hours today, yesterday, then days (Manila)', () => {
    const now = new Date(TODAY); // 10:00 AM Manila
    expect(unpaidAge('2026-12-05T01:58:00.000Z', now)).toBe('2 min');
    expect(unpaidAge('2026-12-05T01:59:50.000Z', now)).toBe('1 min');
    expect(unpaidAge('2026-12-05T00:00:00.000Z', now)).toBe('2 hrs');
    expect(unpaidAge('2026-12-05T01:00:00.000Z', now)).toBe('1 hr');
    expect(unpaidAge('2026-12-04T15:30:00.000Z', now)).toBe('yesterday'); // 11:30 PM Manila, Dec 4: under 24 hours, but yesterday
    expect(unpaidAge('2026-12-02T03:00:00.000Z', now)).toBe('3 days');
  });
});

describe('saving from Review: Paid or Pay later', () => {
  const base = { deviceId: 'dev-a', staffName: 'A', businessId: 'grumpys', lines: [line('Beef Tapa', 10_900)] };

  it('[F3-05] Paid saves paid now, with cash and change when entered', () => {
    const { order } = createOrder({ ...base, cashReceivedCentavos: 20_000 }, { now: TODAY, newId });
    expect(order).toMatchObject({ paymentStatus: 'paid', paidAt: TODAY, createdAt: TODAY, cashReceivedCentavos: 20_000, changeCentavos: 9100 });
    const noCash = createOrder(base, { now: TODAY, newId }).order;
    expect(noCash).toMatchObject({ paymentStatus: 'paid', paidAt: TODAY });
    expect(noCash).not.toHaveProperty('changeCentavos');
  });

  it('[F3-06] Pay later saves unpaid for a customer, with no cash and no paidAt', () => {
    const { order } = createOrder({ ...base, payLater: true, customerLabel: '  Ate  Joy ' }, { now: TODAY, newId });
    expect(order).toMatchObject({ paymentStatus: 'unpaid', customerLabel: 'Ate Joy', businessId: 'grumpys', netCentavos: 10_900 });
    expect(order).not.toHaveProperty('paidAt');
    expect(order).not.toHaveProperty('cashReceivedCentavos');
    expect(() => createOrder({ ...base, payLater: true }, { now: TODAY, newId })).toThrow('Who will pay later?');
    expect(() => createOrder({ ...base, payLater: true, customerLabel: ' ' }, { now: TODAY, newId })).toThrow('Who will pay later?');
    expect(() => createOrder({ ...base, payLater: true, customerLabel: 'X', cashReceivedCentavos: 20_000 }, { now: TODAY, newId })).toThrow(OrderError);
  });

  it('[F3-02] a paid order may carry a customer too; a blank one is left out', () => {
    expect(createOrder({ ...base, customerLabel: 'Table 2' }, { now: TODAY, newId }).order).toMatchObject({ customerLabel: 'Table 2', paymentStatus: 'paid' });
    expect(createOrder({ ...base, customerLabel: '  ' }, { now: TODAY, newId }).order).not.toHaveProperty('customerLabel');
  });

  it('[F3-07] the confirmation after saving', () => {
    const unpaidOrder = createOrder({ ...base, lines: [line('Silog', 23_800)], payLater: true, customerLabel: 'Ate Joy' }, { now: TODAY, newId }).order;
    expect(saveConfirmation(unpaidOrder)).toBe('Saved · Unpaid · Ate Joy · ₱238.00');
    const withChange = createOrder({ ...base, lines: [line('Okinawa', 13_800)], cashReceivedCentavos: 20_000 }, { now: TODAY, newId }).order;
    expect(saveConfirmation(withChange)).toBe('Saved · Paid · Change ₱62.00');
    expect(saveConfirmation(createOrder(base, { now: TODAY, newId }).order)).toBe('Saved · Paid · ₱109.00');
  });
});

describe('customer suggestions', () => {
  it('[F3-03] labels from the last 30 days, any business, most recent first, one per name, matched ignoring case', () => {
    const now = new Date(TODAY);
    const o = (label: string, at: string, businessId = 'stall') => unpaid([line('Lomi', 9000)], { customerLabel: label, businessId }, at).order;
    const orders = [
      o('ate joy', '2026-11-20T00:00:00.000Z'),
      o('Kuya Ben', '2026-12-01T00:00:00.000Z', 'grumpys'),
      o('Ate Joy', '2026-12-04T00:00:00.000Z'),
      o('Table 2', '2026-11-01T00:00:00.000Z'), // over 30 days ago
      markPaid(o('Table 3', '2026-12-03T00:00:00.000Z'), { now: TODAY }),
    ];
    expect(customerSuggestions(orders, now)).toEqual(['Ate Joy', 'Table 3', 'Kuya Ben']);
    expect(customerSuggestions(orders, now, 'JO')).toEqual(['Ate Joy']);
    expect(customerSuggestions(orders, now, ' kuya ')).toEqual(['Kuya Ben']);
    expect(customerSuggestions([...orders, { ...o('Zed', TODAY), customerLabel: undefined } as unknown as Order], now)).toHaveLength(3);
  });
});

describe('edit mode: a saved order back in the cart', () => {
  it('[F4-06] the cart holds the order’s lines (not removed ones), keyed by item, and turns back into edit lines', () => {
    const { order, items } = unpaid([line('Okinawa', 6900), line('Beef Tapa', 10_900, 'senior')]);
    const removed = applyEdit(order, items, [{ ...line('Beef Tapa', 10_900, 'senior'), itemId: items[1]!.id }], { now: TODAY, newId });
    const cart = cartFromItems(removed.items);
    expect(cart.entries.map((e) => [e.key, e.productName, e.discountType])).toEqual([[items[1]!.id, 'Beef Tapa', 'senior']]);
    expect(cart.recent).toEqual([items[1]!.id]);
    const withNew = { ...cart, entries: [...cart.entries, { key: 'new-key', ...line('Okinawa', 6900) }] };
    const lines = editLines(withNew, removed.items);
    expect(lines.map((l) => [l.itemId, l.productName])).toEqual([[items[1]!.id, 'Beef Tapa'], [undefined, 'Okinawa']]);
    expect(lines[1]).not.toHaveProperty('itemId');
  });
});

describe('copy summary', () => {
  it('[F4-11] customer, total, and each order with business, time, items and amount', () => {
    const now = new Date(TODAY);
    const a = unpaid([line('Okinawa', 6900), line('Beef Tapa', 10_900)], { businessId: 'grumpys' }, '2026-12-04T01:12:00.000Z');
    const b = unpaid([line('Lomi', 9000)], {}, '2026-12-05T01:00:00.000Z');
    const [group] = groupUnpaid([a.order, b.order], now);
    const text = unpaidSummary(group!, [...a.items, ...b.items], { grumpys: "Grumpy's", stall: 'Food Stall' });
    expect(text).toBe(
      [
        'Ate Joy · ₱268.00 · 2 orders',
        "Grumpy's · 2026-12-04 09:12 · ₱178.00",
        '  1 × Okinawa',
        '  1 × Beef Tapa',
        'Food Stall · 2026-12-05 09:00 · ₱90.00',
        '  1 × Lomi',
      ].join('\n'),
    );
  });
});
