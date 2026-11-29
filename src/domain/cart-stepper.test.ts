/** Repeat-last stepper (HANDOFF_v3 E6): the last-added stack, +, −, Undo. */
import { describe, expect, it } from 'vitest';
import {
  EMPTY_CART,
  addConfiguredToCart,
  addCustomItem,
  addProductToCart,
  cartTotals,
  decreaseLast,
  entryName,
  increaseLast,
  isCart,
  lastAddedEntry,
  markEntry,
  removeEntry,
  setQty,
  stepperName,
  undoRemoval,
  type Cart,
} from './cart.ts';
import { makeMilktea, makeProduct } from './testing/fixtures.ts';

const keys = () => {
  let n = 0;
  return () => `k${++n}`;
};
const milktea = makeMilktea();
const pancit = makeProduct({ id: 'p-pancit', name: 'Pancit', priceCentavos: 12_000 });
const lomi = makeProduct({ id: 'p-lomi', name: 'Lomi', priceCentavos: 1003 });
const okinawa700 = { 'g-flavor': ['o-okinawa'], 'g-size': ['o-700'] };
const winter500 = { 'g-flavor': ['o-winter'], 'g-size': ['o-500'] };

const rows = (c: Cart) => c.entries.map((e) => `${entryName(e)}×${e.qty}:${e.discountType}`);

/** Pancit, then Lomi, then Milktea Okinawa 700ml: k1, k2, k3. */
function threeLines() {
  const k = keys();
  let c = addProductToCart(EMPTY_CART, pancit, 1, k);
  c = addProductToCart(c, lomi, 1, k);
  c = addConfiguredToCart(c, milktea, okinawa700, 1, k);
  return { c, k };
}

describe('last-added stack', () => {
  it('pushes each added line; re-adding moves a line to the top instead of duplicating it', () => {
    const { c, k } = threeLines();
    expect(c.recent).toEqual(['k1', 'k2', 'k3']);
    const again = addProductToCart(c, pancit, 1, k);
    expect(again.recent).toEqual(['k2', 'k3', 'k1']);
    expect(lastAddedEntry(again)?.productName).toBe('Pancit');
  });

  it('custom items are pushed too', () => {
    const { c, k } = threeLines();
    const next = addCustomItem(c, { name: 'Extra rice', priceCentavos: 1500, qty: 1 }, k);
    expect(next.recent).toEqual(['k1', 'k2', 'k3', 'k4']);
    expect(entryName(lastAddedEntry(next)!)).toBe('Extra rice');
  });

  it('a quantity change in checkout does not reorder the stack', () => {
    const { c } = threeLines();
    const next = setQty(c, 'k1', 5);
    expect(next.recent).toEqual(['k1', 'k2', 'k3']);
    expect(lastAddedEntry(next)?.key).toBe('k3');
  });

  it('removing a line in checkout drops it, so the stepper moves to the previous line', () => {
    const { c } = threeLines();
    const next = removeEntry(c, 'k3');
    expect(next.recent).toEqual(['k1', 'k2']);
    expect(lastAddedEntry(next)?.productName).toBe('Lomi');
    expect(lastAddedEntry(removeEntry(next, 'k1'))?.productName).toBe('Lomi');
  });

  it('is empty for an empty cart; a cart without a stack falls back to its last line', () => {
    expect(lastAddedEntry(EMPTY_CART)).toBeUndefined();
    const { c } = threeLines();
    expect(lastAddedEntry({ entries: c.entries })?.key).toBe('k3');
  });

  it('same product with different options are separate stack entries (merge key includes options)', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, k);
    c = addConfiguredToCart(c, milktea, winter500, 1, k);
    expect(c.recent).toEqual(['k1', 'k2']);
    // The same options in another group order are the same line.
    c = addConfiguredToCart(c, milktea, { 'g-size': ['o-700'], 'g-flavor': ['o-okinawa'] }, 1, k);
    expect(c.recent).toEqual(['k2', 'k1']);
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×2:none', 'Milktea – Wintermelon, 500ml×1:none']);
  });

  it('a restored cart with a bad stack is rejected; a good one passes', () => {
    const { c } = threeLines();
    expect(isCart(c)).toBe(true);
    expect(isCart({ ...c, recent: 'k1' })).toBe(false);
    expect(isCart({ ...c, recent: [1] })).toBe(false);
  });
});

describe('stepper +', () => {
  it('adds one more of exactly the last line (product and options)', () => {
    const { c } = threeLines();
    const next = increaseLast(c);
    expect(rows(next)).toEqual(['Pancit×1:none', 'Lomi×1:none', 'Milktea – Okinawa, 700ml×2:none']);
    expect(next.recent).toEqual(['k1', 'k2', 'k3']);
  });

  it('keeps the discount type of a marked line, and the discount recalculates', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = markEntry(c, 'k1', 'senior', k); // qty 1: the same entry becomes senior
    expect(stepperName(lastAddedEntry(c)!)).toBe('Pancit (Senior)');
    c = increaseLast(c);
    expect(rows(c)).toEqual(['Pancit×2:senior']);
    expect(cartTotals(c)).toMatchObject({ grossCentavos: 24_000, discountCentavos: 4800, netCentavos: 19_200 });
  });

  it('does nothing on an empty cart', () => {
    expect(increaseLast(EMPTY_CART)).toBe(EMPTY_CART);
  });
});

describe('stepper − and Undo', () => {
  it('− takes one off the last line', () => {
    const { c } = threeLines();
    const twice = increaseLast(c);
    const { cart, removed } = decreaseLast(twice);
    expect(removed).toBeUndefined();
    expect(rows(cart)).toEqual(rows(c));
  });

  it('− at ×1 removes the line, and the stepper moves to the previous line', () => {
    const { c } = threeLines();
    const { cart, removed } = decreaseLast(c);
    expect(rows(cart)).toEqual(['Pancit×1:none', 'Lomi×1:none']);
    expect(removed).toMatchObject({ index: 2, entry: { key: 'k3', qty: 1 } });
    expect(lastAddedEntry(cart)?.productName).toBe('Lomi');
    expect(cart.recent).toEqual(['k1', 'k2']);
  });

  it('Undo restores the line at its position, with its quantity, as the stepper line again', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, lomi, 1, k);
    c = addProductToCart(c, pancit, 1, k); // Pancit ×2 is now the last line, but listed first
    c = decreaseLast(c).cart; // ×1
    const { cart, removed } = decreaseLast(c);
    expect(rows(cart)).toEqual(['Lomi×1:none']);
    const back = undoRemoval(cart, removed!);
    expect(rows(back)).toEqual(['Pancit×1:none', 'Lomi×1:none']);
    expect(lastAddedEntry(back)?.key).toBe('k1');
    expect(back.recent).toEqual(['k2', 'k1']);
  });

  it('Undo after the same line was added again merges instead of duplicating', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, k);
    const { cart, removed } = decreaseLast(c);
    c = addConfiguredToCart(cart, milktea, okinawa700, 1, k);
    const back = undoRemoval(c, removed!);
    expect(rows(back)).toEqual(['Milktea – Okinawa, 700ml×2:none']);
  });

  it('Undo of the only line brings the cart back from empty', () => {
    const c = addProductToCart(EMPTY_CART, pancit, 1, keys());
    const { cart, removed } = decreaseLast(c);
    expect(cart.entries).toEqual([]);
    expect(lastAddedEntry(cart)).toBeUndefined();
    expect(rows(undoRemoval(cart, removed!))).toEqual(['Pancit×1:none']);
  });

  it('a marked line removed by − comes back marked, and totals follow', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, lomi, 1, k);
    c = markEntry(c, 'k2', 'pwd', k);
    const { cart, removed } = decreaseLast(c);
    expect(cartTotals(cart).discountCentavos).toBe(0);
    const back = undoRemoval(cart, removed!);
    expect(rows(back)).toEqual(['Pancit×1:none', 'Lomi×1:pwd']);
    expect(cartTotals(back).discountCentavos).toBe(201);
  });

  it('does nothing on an empty cart', () => {
    expect(decreaseLast(EMPTY_CART)).toEqual({ cart: EMPTY_CART });
  });
});
