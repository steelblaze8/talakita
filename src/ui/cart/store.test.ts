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
    s = cartReducer(s, { type: 'increaseLast' });
    expect(s.cart.entries[0]!.qty).toBe(2);
    const bad = cartReducer(s, { type: 'addConfigured', product: milktea, selection: {}, qty: 1 });
    expect(bad).toBe(s);
  });

  it('stepper −: decreases, removes at ×1 with an undo, and Undo restores it', () => {
    let s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit, qty: 2 });
    s = cartReducer(s, { type: 'decreaseLast' });
    expect(s.cart.entries[0]!.qty).toBe(1);
    expect(s.undo).toBeUndefined();

    s = cartReducer(s, { type: 'decreaseLast' });
    expect(s.cart.entries).toEqual([]);
    expect(s.undo?.entry).toMatchObject({ productName: 'Pancit', qty: 1 });

    s = cartReducer(s, { type: 'undoRemoval' });
    expect(s.cart.entries).toMatchObject([{ productName: 'Pancit', qty: 1 }]);
    expect(s.undo).toBeUndefined();
    expect(cartReducer(s, { type: 'undoRemoval' })).toBe(s); // nothing to undo
  });

  it('dismissing the undo keeps the cart; a later − replaces the undo', () => {
    let s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit });
    s = cartReducer(s, { type: 'decreaseLast' });
    const dismissed = cartReducer(s, { type: 'dismissUndo' });
    expect(dismissed.undo).toBeUndefined();
    expect(dismissed.cart).toBe(s.cart);

    s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit, qty: 2 });
    s = { ...s, undo: { entry: { ...s.cart.entries[0]!, key: 'old' }, index: 0 } };
    s = cartReducer(s, { type: 'decreaseLast' }); // ×2 → ×1: no removal, so the old undo goes
    expect(s.undo).toBeUndefined();
  });

  it('never stores the pending undo', () => {
    vi.stubGlobal('sessionStorage', memoryStorage());
    let s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit, qty: 2 });
    s = { ...s, undo: { entry: s.cart.entries[0]!, index: 0 } };
    saveCartState(s);
    expect(sessionStorage.getItem('talakita.cart')).not.toContain('undo');
    expect(loadCartState().undo).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('[F3-07] saving empties the cart and shows the note until the next order starts', () => {
    let s = cartReducer(EMPTY_STATE, { type: 'add', product: pancit });
    s = cartReducer(s, { type: 'setCustomer', customerInput: 'Ate Joy' });
    expect(s.customerInput).toBe('Ate Joy');
    s = cartReducer(s, { type: 'saved', note: { orderId: 'o1', message: 'Saved · Paid · ₱120.00' } });
    expect(s).toEqual({ ...EMPTY_STATE, saved: { orderId: 'o1', message: 'Saved · Paid · ₱120.00' } });
    expect(cartReducer(s, { type: 'setCash', cashInput: '1' }).saved).toBeDefined();
    expect(cartReducer(s, { type: 'add', product: pancit }).saved).toBeUndefined();
    expect(cartReducer(s, { type: 'increaseLast' }).saved).toBeDefined(); // nothing to repeat: unchanged
    expect(cartReducer(s, { type: 'dismissSaved' }).saved).toBeUndefined();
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
    const s: CartState = { ...cartReducer(EMPTY_STATE, { type: 'add', product: pancit }), cashInput: '200', customerInput: 'Ate Joy' };
    saveCartState({ ...s, saved: { orderId: 'o1', message: 'x' } });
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
    expect(loadCartState()).toEqual({ cart, beneficiaries: [], cashInput: '', customerInput: '' });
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
