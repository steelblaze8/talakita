import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMilktea, makeProduct } from '../../domain/testing/fixtures.ts';
import { EMPTY_STATE, cartReducer, loadCartState, saveCartState, type CartState } from './store.ts';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const pancit = makeProduct({ id: 'p1', name: 'Pancit', priceCentavos: 12_000 });

describe('cartReducer', () => {
  it('adds, changes quantity, marks a discount and clears', () => {
    let s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit, qty: 2 });
    expect(s.cart.entries).toMatchObject([{ productId: 'p1', qty: 2, discountType: 'none' }]);

    const key = s.cart.entries[0]!.key;
    s = cartReducer(s, { type: 'mark', key, discountType: 'senior' });
    expect(s.cart.entries.map((e) => [e.qty, e.discountType])).toEqual([
      [1, 'none'],
      [1, 'senior'],
    ]);

    s = cartReducer(s, { type: 'setCash', cashInput: '500' });
    s = cartReducer(s, { type: 'setBeneficiaries', beneficiaries: [{ type: 'senior', name: 'Lola' }] });
    expect(s).toMatchObject({ cashInput: '500', beneficiaries: [{ name: 'Lola' }] });

    expect(cartReducer(s, { type: 'clear' })).toBe(EMPTY_STATE);
  });

  it('setProductQty to 0 removes the product', () => {
    const s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit });
    expect(cartReducer(s, { type: 'setProductQty', product: pancit, qty: 0 }).cart.entries).toEqual([]);
  });

  it('adds a product with options and repeats the last line; ignores an invalid selection', () => {
    const milktea = makeMilktea();
    const sel = { 'g-flavor': ['o-okinawa'], 'g-size': ['o-700'] };
    let s = cartReducer(EMPTY_STATE, { type: 'addConfigured', product: milktea, selection: sel, qty: 1 });
    expect(s.cart.entries).toMatchObject([{ displayName: 'Milktea – Okinawa, 700ml', unitPriceCentavos: 10_900 }]);
    s = cartReducer(s, { type: 'repeatLast' });
    expect(s.cart.entries[0]!.qty).toBe(2);
    const bad = cartReducer(s, { type: 'addConfigured', product: milktea, selection: {}, qty: 1 });
    expect(bad).toBe(s);
  });

  it('adds a custom item', () => {
    const s = cartReducer(EMPTY_STATE, { type: 'addCustom', input: { name: 'Extra rice', priceCentavos: 1500, qty: 1 } });
    expect(s.cart.entries).toMatchObject([{ productName: 'Extra rice', unitPriceCentavos: 1500 }]);
  });
});

describe('cart persistence (sessionStorage)', () => {
  beforeEach(() => vi.stubGlobal('sessionStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('round-trips a cart in progress', () => {
    const s: CartState = { ...cartReducer(EMPTY_STATE, { type: 'add', product: pancit }), cashInput: '200' };
    saveCartState(s);
    expect(loadCartState()).toEqual(s);
  });

  it('removes the entry when the cart is empty', () => {
    saveCartState({ ...EMPTY_STATE, cashInput: '1' });
    saveCartState(EMPTY_STATE);
    expect(sessionStorage.length).toBe(0);
    expect(loadCartState()).toBe(EMPTY_STATE);
  });

  it.each([
    ['junk', '{oops'],
    ['not a cart', JSON.stringify({ cart: { entries: 'x' } })],
  ])('falls back to an empty cart on %s', (_label, raw) => {
    sessionStorage.setItem('talakita.cart', raw);
    expect(loadCartState()).toBe(EMPTY_STATE);
  });

  it('fills in missing optional fields', () => {
    const { cart } = cartReducer(EMPTY_STATE, { type: 'add', product: pancit });
    sessionStorage.setItem('talakita.cart', JSON.stringify({ cart, beneficiaries: 'x', cashInput: 5 }));
    expect(loadCartState()).toEqual({ cart, beneficiaries: [], cashInput: '' });
  });

  it('keeps working when storage throws (full or blocked)', () => {
    vi.stubGlobal('sessionStorage', {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    });
    expect(() => saveCartState(cartReducer(EMPTY_STATE, { type: 'add', product: pancit }))).not.toThrow();
    expect(loadCartState()).toBe(EMPTY_STATE);
  });
});
