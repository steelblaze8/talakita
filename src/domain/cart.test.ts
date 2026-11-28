import { describe, expect, it } from 'vitest';
import {
  CUSTOM_ITEM_NAME,
  EMPTY_CART,
  MAX_QTY,
  addCustomItem,
  addProductToCart,
  cartGross,
  cartLines,
  cartTotals,
  cartUnits,
  hasMarkedLines,
  isCart,
  markEntry,
  removeEntry,
  setProductQty,
  setQty,
  unmarkedQtyOf,
  type Cart,
} from './cart.ts';
import { makeProduct } from './testing/fixtures.ts';

const keys = () => {
  let n = 0;
  return () => `k${++n}`;
};
const pancit = makeProduct({ id: 'p-pancit', name: 'Pancit', priceCentavos: 12_000 });
const tea = makeProduct({ id: 'p-tea', name: 'Iced tea', priceCentavos: 3500 });

const summary = (c: Cart) => c.entries.map((e) => `${e.productName}×${e.qty}:${e.discountType}`);

describe('adding', () => {
  it('tap adds 1 and repeated taps merge into one line', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, tea, 1, k);
    c = addProductToCart(c, pancit, 1, k);
    expect(summary(c)).toEqual(['Pancit×2:none', 'Iced tea×1:none']);
    expect(cartUnits(c)).toBe(3);
    expect(cartGross(c)).toBe(27_500);
  });

  it('a changed price is a separate line (price snapshot)', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, { ...pancit, priceCentavos: 13_000 }, 1, k);
    expect(c.entries).toHaveLength(2);
  });

  it('ignores zero and clamps huge quantities', () => {
    const k = keys();
    expect(addProductToCart(EMPTY_CART, pancit, 0, k)).toBe(EMPTY_CART);
    expect(addProductToCart(EMPTY_CART, pancit, 5000, k).entries[0]!.qty).toBe(MAX_QTY);
    expect(addProductToCart(EMPTY_CART, pancit, 2.7, k).entries[0]!.qty).toBe(2);
  });

  it('custom items: default name, own line, no productId', () => {
    const k = keys();
    let c = addCustomItem(EMPTY_CART, { name: '  ', priceCentavos: 2500, qty: 2 }, k);
    c = addCustomItem(c, { name: 'Ice', priceCentavos: 500, qty: 1 }, k);
    c = addCustomItem(c, { priceCentavos: 500, qty: 0 }, k);
    expect(summary(c)).toEqual([`${CUSTOM_ITEM_NAME}×2:none`, 'Ice×1:none']);
    expect(c.entries[0]).not.toHaveProperty('productId');
  });
});

describe('quantities', () => {
  it('setQty changes or removes; removeEntry removes', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, tea, 1, k);
    c = setQty(c, 'k1', 4);
    expect(summary(c)).toEqual(['Pancit×4:none', 'Iced tea×1:none']);
    expect(summary(setQty(c, 'k1', 0))).toEqual(['Iced tea×1:none']);
    expect(summary(removeEntry(c, 'k2'))).toEqual(['Pancit×4:none']);
  });

  it('long-press set quantity targets the unmarked units of a product', () => {
    const k = keys();
    let c = setProductQty(EMPTY_CART, pancit, 3, k);
    expect(unmarkedQtyOf(c, pancit.id)).toBe(3);
    c = markEntry(c, 'k1', 'senior', k); // 2 unmarked + 1 senior
    c = setProductQty(c, pancit, 5, k);
    expect(summary(c)).toEqual(['Pancit×5:none', 'Pancit×1:senior']);
    expect(unmarkedQtyOf(c, pancit.id)).toBe(5);
    expect(summary(setProductQty(c, pancit, 0, k))).toEqual(['Pancit×1:senior']);
  });
});

describe('senior/PWD marking', () => {
  it('marking a single unit line changes its type', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = markEntry(c, 'k1', 'senior', k);
    expect(summary(c)).toEqual(['Pancit×1:senior']);
    expect(hasMarkedLines(c)).toBe(true);
  });

  it('marking a qty>1 line splits off one unit', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 3, k);
    c = markEntry(c, 'k1', 'pwd', k);
    expect(summary(c)).toEqual(['Pancit×2:none', 'Pancit×1:pwd']);
    expect(c.entries[1]!.key).toBe('k2');
  });

  it('switching type of a marked line does not split', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 3, k);
    c = markEntry(c, 'k1', 'senior', k);
    c = markEntry(c, 'k2', 'pwd', k);
    expect(summary(c)).toEqual(['Pancit×2:none', 'Pancit×1:pwd']);
  });

  it('unmarking merges back into the unmarked line, or just unmarks', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 3, k);
    c = markEntry(c, 'k1', 'senior', k);
    expect(summary(markEntry(c, 'k2', 'none', k))).toEqual(['Pancit×3:none']);

    let single = addProductToCart(EMPTY_CART, tea, 1, k);
    const teaKey = single.entries[0]!.key;
    single = markEntry(single, teaKey, 'senior', k);
    expect(summary(markEntry(single, teaKey, 'none', k))).toEqual(['Iced tea×1:none']);
  });

  it('no-ops for unknown keys or the same type', () => {
    const k = keys();
    const c = addProductToCart(EMPTY_CART, pancit, 1, k);
    expect(markEntry(c, 'nope', 'senior', k)).toBe(c);
    expect(markEntry(c, 'k1', 'none', k)).toBe(c);
  });

  it('a marked line +1 stays its own line; grid taps go to the unmarked line', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 2, k);
    c = markEntry(c, 'k1', 'senior', k);
    c = setQty(c, 'k2', 2);
    c = addProductToCart(c, pancit, 1, k);
    expect(summary(c)).toEqual(['Pancit×2:none', 'Pancit×2:senior']);
  });
});

describe('totals', () => {
  it('case A through the cart: ₱190 gross, ₱24 discount, ₱166 due', () => {
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addProductToCart(c, tea, 2, k);
    c = markEntry(c, 'k1', 'senior', k);
    expect(cartTotals(c)).toMatchObject({ grossCentavos: 19_000, discountCentavos: 2400, netCentavos: 16_600 });
    expect(cartLines(c)[0]).not.toHaveProperty('key');
  });
});

describe('isCart (restoring saved state)', () => {
  it('accepts a real cart and rejects junk', () => {
    const c = addProductToCart(EMPTY_CART, pancit, 2, keys());
    expect(isCart(JSON.parse(JSON.stringify(c)))).toBe(true);
    expect(isCart(EMPTY_CART)).toBe(true);
    expect(isCart(null)).toBe(false);
    expect(isCart({})).toBe(false);
    expect(isCart({ entries: [null] })).toBe(false);
    expect(isCart({ entries: [{ ...c.entries[0], qty: 0 }] })).toBe(false);
    expect(isCart({ entries: [{ ...c.entries[0], discountType: 'vip' }] })).toBe(false);
  });
});
