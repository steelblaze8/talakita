/**
 * Cart state shared by the order and Review screens. Kept in session
 * storage so an accidental reload or update mid-sale doesn't lose the order.
 */
import { createContext, useContext } from 'react';
import {
  EMPTY_CART,
  addConfiguredToCart,
  addCustomItem,
  decreaseLast,
  increaseLast,
  undoRemoval,
  type OptionSelection,
  addProductToCart,
  isCart,
  markEntry,
  setEntryNote,
  setProductQty,
  setQty,
  type Beneficiary,
  type Cart,
  type CustomItemInput,
  type DiscountType,
  type PricedProduct,
  type RemovedLine,
} from '../../domain/index.ts';

export interface CartState {
  cart: Cart;
  beneficiaries: Beneficiary[];
  cashInput: string;
  /** The Customer field on Review (specs/v4 F3-02). */
  customerInput: string;
  /** The order's note on Review (specs/v4 F11-03). */
  noteInput: string;
  /** The line the stepper's − just removed, while its Undo toast shows (HANDOFF_v3 E6). Not stored. */
  undo?: RemovedLine;
  /** The order just saved, for the confirmation on the order screen (F3-07). Not stored. */
  saved?: SavedNote;
  /** Edit mode (specs/v4 F4-06): the cart holds this unpaid order's lines. Stored, so a reload keeps it. */
  editing?: EditTarget;
  /**
   * Late entry (specs/v4 F9-01, F9-05): when this sale happened, ISO UTC;
   * missing = Now. Back to Now after every save, on Back to now and when the
   * cart empties. Stored like the cart, so a reload keeps it; session storage
   * ends with the app, so reopening is back to Now.
   */
  saleTime?: string;
}

export interface EditTarget {
  orderId: string;
  customer: string;
  businessId: string;
  /** The order's item ids when editing began: cart entries with these keys keep their item. */
  itemIds: string[];
}

function isEditTarget(v: unknown): v is EditTarget {
  const t = v as EditTarget;
  return (
    typeof v === 'object' && v !== null && typeof t.orderId === 'string' && typeof t.customer === 'string' &&
    typeof t.businessId === 'string' && Array.isArray(t.itemIds) && t.itemIds.every((i) => typeof i === 'string')
  );
}

export interface SavedNote {
  orderId: string;
  /** "Saved · Paid · Change ₱62.00". */
  message: string;
  /** Saved into a day this phone already closed (F9-09): offer "Close Dec 9 again". */
  closeAgain?: { businessId: string; date: string };
}

export const EMPTY_STATE: CartState = { cart: EMPTY_CART, beneficiaries: [], cashInput: '', customerInput: '', noteInput: '' };

export type CartAction =
  | { type: 'add'; product: PricedProduct; qty?: number }
  | { type: 'addConfigured'; product: PricedProduct; selection: OptionSelection; qty: number }
  | { type: 'increaseLast' }
  | { type: 'decreaseLast' }
  | { type: 'undoRemoval' }
  | { type: 'dismissUndo' }
  | { type: 'setProductQty'; product: PricedProduct; qty: number }
  | { type: 'addCustom'; input: CustomItemInput }
  | { type: 'setQty'; key: string; qty: number }
  | { type: 'mark'; key: string; discountType: DiscountType }
  | { type: 'setBeneficiaries'; beneficiaries: Beneficiary[] }
  | { type: 'setCash'; cashInput: string }
  | { type: 'setCustomer'; customerInput: string }
  /** A line's note (F11-01) and the order's (F11-03). */
  | { type: 'setLineNote'; key: string; note: string }
  | { type: 'setNote'; noteInput: string }
  /** Sale time (F9-01); undefined = Now. */
  | { type: 'setSaleTime'; saleTime?: string | undefined }
  /** The order was saved: empty the cart and show the confirmation. */
  | { type: 'saved'; note: SavedNote }
  | { type: 'dismissSaved' }
  /** Edit mode: replaces the cart with the order's lines. */
  | { type: 'startEdit'; editing: EditTarget; cart: Cart; beneficiaries: Beneficiary[]; note?: string | undefined }
  | { type: 'clear' };

/** Adding to the next order hides the last confirmation (F3-07). */
const STARTS_NEXT_ORDER = new Set<CartAction['type']>(['add', 'addConfigured', 'addCustom', 'setProductQty', 'increaseLast']);

export function cartReducer(state: CartState, action: CartAction): CartState {
  let next = reduce(state, action);
  // F9-05: an emptied cart is back to Now, so the next order is never backdated by accident.
  if (next.saleTime !== undefined && next.cart.entries.length === 0) {
    const { saleTime: _t, ...rest } = next;
    next = rest;
  }
  if (next.saved && STARTS_NEXT_ORDER.has(action.type) && next.cart !== state.cart) {
    const { saved: _saved, ...rest } = next;
    return rest;
  }
  return next;
}

const newKey = () => crypto.randomUUID();

function reduce(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add':
      return { ...state, cart: addProductToCart(state.cart, action.product, action.qty ?? 1, newKey) };
    case 'addConfigured':
      // The option sheet only enables Add for a valid selection; an invalid one leaves the cart unchanged.
      try {
        return { ...state, cart: addConfiguredToCart(state.cart, action.product, action.selection, action.qty, newKey) };
      } catch {
        return state;
      }
    case 'increaseLast':
      return { ...state, cart: increaseLast(state.cart) };
    case 'decreaseLast': {
      const { cart, removed } = decreaseLast(state.cart);
      const { undo: _undo, ...rest } = state;
      return removed ? { ...rest, cart, undo: removed } : { ...rest, cart };
    }
    case 'undoRemoval': {
      if (!state.undo) return state;
      const { undo, ...rest } = state;
      return { ...rest, cart: undoRemoval(state.cart, undo) };
    }
    case 'dismissUndo': {
      const { undo: _undo, ...rest } = state;
      return rest;
    }
    case 'setProductQty':
      return { ...state, cart: setProductQty(state.cart, action.product, action.qty, newKey) };
    case 'addCustom':
      return { ...state, cart: addCustomItem(state.cart, action.input, newKey) };
    case 'setQty':
      return { ...state, cart: setQty(state.cart, action.key, action.qty) };
    case 'mark':
      return { ...state, cart: markEntry(state.cart, action.key, action.discountType, newKey) };
    case 'setBeneficiaries':
      return { ...state, beneficiaries: action.beneficiaries };
    case 'setCash':
      return { ...state, cashInput: action.cashInput };
    case 'setCustomer':
      return { ...state, customerInput: action.customerInput };
    case 'setLineNote':
      return { ...state, cart: setEntryNote(state.cart, action.key, action.note) };
    case 'setNote':
      return { ...state, noteInput: action.noteInput };
    case 'setSaleTime': {
      const { saleTime: _t, ...rest } = state;
      return action.saleTime === undefined ? rest : { ...rest, saleTime: action.saleTime };
    }
    case 'saved':
      return { ...EMPTY_STATE, saved: action.note };
    case 'dismissSaved': {
      const { saved: _saved, ...rest } = state;
      return rest;
    }
    case 'startEdit':
      return { ...EMPTY_STATE, cart: action.cart, beneficiaries: action.beneficiaries, noteInput: action.note ?? '', editing: action.editing };
    case 'clear':
      return EMPTY_STATE;
  }
}

const STORAGE_KEY = 'talakita.cart';

export function loadCartState(): CartState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<CartState>;
    if (!isCart(parsed.cart)) return EMPTY_STATE;
    return {
      cart: parsed.cart,
      beneficiaries: Array.isArray(parsed.beneficiaries) ? parsed.beneficiaries : [],
      cashInput: typeof parsed.cashInput === 'string' ? parsed.cashInput : '',
      customerInput: typeof parsed.customerInput === 'string' ? parsed.customerInput : '',
      noteInput: typeof parsed.noteInput === 'string' ? parsed.noteInput : '',
      ...(isEditTarget(parsed.editing) ? { editing: parsed.editing } : {}),
      ...(typeof parsed.saleTime === 'string' && !Number.isNaN(Date.parse(parsed.saleTime)) && parsed.cart.entries.length > 0
        ? { saleTime: parsed.saleTime }
        : {}),
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function saveCartState(state: CartState): void {
  try {
    if (state.cart.entries.length === 0 && state.beneficiaries.length === 0 && !state.cashInput && !state.customerInput && !state.noteInput && !state.editing) {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      const { undo: _undo, saved: _saved, ...kept } = state;
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    }
  } catch {
    // Storage full or unavailable: the cart still works in memory.
  }
}

export const CartContext = createContext<{ state: CartState; dispatch: (a: CartAction) => void } | null>(null);

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
