import { describe, expect, it } from 'vitest';
import { isOrder, isOrderItem } from './backup.ts';
import { EMPTY_CART, addProductToCart, cartLines, markEntry, setEntryNote, setProductQty, unmarkedQtyOf, type Cart } from './cart.ts';
import { ordersCsv, salesCsv } from './csv.ts';
import { MAX_NOTE, cleanNote } from './note.ts';
import { createOrder, isAllowedItemChange, isAllowedOrderChange } from './order.ts';
import { applyEdit, cartFromItems, editLines } from './payment.ts';
import { buildSlip, renderSlipText, slipToText } from './slip.ts';
import { makeProduct } from './testing/fixtures.ts';

const now = '2026-04-10T04:00:00.000Z';
let n = 0;
const newId = () => `n-${++n}`;
const tapa = makeProduct({ id: 'tapa', name: 'Beef Tapa', priceCentavos: 10_900 });
const add = (c: Cart, qty = 1) => addProductToCart(c, tapa, qty, newId);
const shape = (c: Cart) => c.entries.map((e) => [e.qty, e.note, e.discountType]);

describe('notes in the cart', () => {
  it('[F11-01] tidies, limits and removes a note', () => {
    expect(cleanNote('  no   egg ')).toBe('no egg');
    expect(cleanNote('   ')).toBeUndefined();
    expect(cleanNote('x'.repeat(200))).toHaveLength(MAX_NOTE);
    let cart = add(EMPTY_CART);
    const key = cart.entries[0]!.key;
    cart = setEntryNote(cart, key, ' no egg ');
    expect(shape(cart)).toEqual([[1, 'no egg', 'none']]);
    expect(setEntryNote(cart, key, 'no egg')).toBe(cart);
    expect(setEntryNote(cart, key, '').entries[0]).not.toHaveProperty('note');
    expect(setEntryNote(cart, 'gone', 'x')).toBe(cart);
  });

  it('[F11-02] a noted line stays separate; adding goes to the plain one; removing the note joins them again', () => {
    let cart = add(EMPTY_CART);
    const noted = cart.entries[0]!.key;
    cart = add(setEntryNote(cart, noted, 'no egg'), 2);
    expect(shape(cart)).toEqual([[1, 'no egg', 'none'], [2, undefined, 'none']]);
    expect(unmarkedQtyOf(cart, 'tapa')).toBe(2);
    expect(shape(setProductQty(cart, tapa, 5, newId))).toEqual([[1, 'no egg', 'none'], [5, undefined, 'none']]);
    expect(shape(setEntryNote(cart, noted, ''))).toEqual([[3, undefined, 'none']]);
  });

  it('[F11-02] Senior/PWD splitting keeps the note on both parts', () => {
    let cart = add(EMPTY_CART, 2);
    cart = setEntryNote(cart, cart.entries[0]!.key, 'no egg');
    expect(shape(markEntry(cart, cart.entries[0]!.key, 'senior', newId))).toEqual([[1, 'no egg', 'none'], [1, 'no egg', 'senior']]);
  });
});

describe('notes on an order', () => {
  const make = (payLater: boolean) => {
    const cart = setEntryNote(add(EMPTY_CART), 'x', '');
    const noted = setEntryNote(cart, cart.entries[0]!.key, 'no egg');
    return createOrder(
      { lines: cartLines(noted), deviceId: 'd', staffName: 'A', note: ' deliver at 3 ', ...(payLater ? { payLater, customerLabel: 'Ate Joy' } : {}) },
      { now, newId },
    );
  };

  it('[F11-03][F11-06] saved with the order and its items, and accepted by backup import', () => {
    const { order, items } = make(false);
    expect(order.note).toBe('deliver at 3');
    expect(items[0]!.note).toBe('no egg');
    expect(isOrder(order) && isOrderItem(items[0])).toBe(true);
    expect(isOrder({ ...order, note: 5 })).toBe(false);
    expect(isOrderItem({ ...items[0], note: 5 })).toBe(false);
  });

  it('[F11-04] on the slip, on screen and printed', () => {
    const { order, items } = make(false);
    const slip = buildSlip(order, items, "Grumpy's");
    expect(slip.note).toBe('deliver at 3');
    expect(slip.lines[0]!.note).toBe('no egg');
    expect(slipToText(slip)).toContain('  Note: no egg');
    const printed = renderSlipText(order, items, { fullName: "Grumpy's" }).map((l) => l.text);
    expect(printed).toContain('  Note: no egg');
    expect(printed).toContain('Note: deliver at 3');
    expect(printed.every((t) => t.length <= 32)).toBe(true);
  });

  it('[F11-05] editing an unpaid order changes or removes either note; paid ones are locked', () => {
    const { order, items } = make(true);
    const cart = cartFromItems(items);
    expect(cart.entries[0]!.note).toBe('no egg');
    const same = applyEdit(order, items, editLines(cart, items), { now: 'z', newId });
    expect(same.order).toBe(order);
    const edited = applyEdit(order, items, editLines(setEntryNote(cart, items[0]!.id, 'extra rice'), items), { now, newId, note: '' });
    expect(edited.items[0]!.note).toBe('extra rice');
    expect(edited.order).not.toHaveProperty('note');
    expect(isAllowedOrderChange(order, edited.order)).toBe(true);
    expect(applyEdit(order, items, editLines(cart, items), { now, newId, note: 'at 5' })).toMatchObject({ order: { note: 'at 5' }, changed: [] });
    const paid = make(false);
    expect(isAllowedOrderChange(paid.order, { ...paid.order, note: 'x' })).toBe(false);
    expect(isAllowedItemChange(paid.items[0]!, { ...paid.items[0]!, note: 'x' })).toBe(false);
  });

  it('[F11-07] both CSVs end with the note', () => {
    const { order, items } = make(false);
    const range = { fromKey: '2026-04-10', toKey: '2026-04-10' };
    const last = (csv: string) => csv.trim().split('\r\n').map((r) => r.split(',').at(-1));
    expect(last(salesCsv([order], items, range))).toEqual(['note', 'no egg']);
    expect(last(ordersCsv([order], range))).toEqual(['note', 'deliver at 3']);
  });
});
