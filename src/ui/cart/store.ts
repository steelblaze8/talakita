/**
 * Cart state shared by the order and checkout screens. Kept in session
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
  /** The line the stepper's − just removed, while its Undo toast shows (HANDOFF_v3 E6). Not stored. */
  undo?: RemovedLine;
}

export const EMPTY_STATE: CartState = { cart: EMPTY_CART, beneficiaries: [], cashInput: '' };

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
  | { type: 'clear' };

const newKey = () => crypto.randomUUID();

export function cartReducer(state: CartState, action: CartAction): CartState {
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
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function saveCartState(state: CartState): void {
  try {
    if (state.cart.entries.length === 0 && state.beneficiaries.length === 0 && !state.cashInput) {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      const { undo: _undo, ...kept } = state;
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
