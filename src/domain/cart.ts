/**
 * The cart before it becomes an order (HANDOFF §6.2, §6.3). Pure, immutable
 * operations; the UI keeps the current Cart in state.
 *
 * Senior/PWD marking is per unit: marking one unit of "Pancit ×3" splits it
 * into "Pancit ×1 (senior)" + "Pancit ×2", because the discount covers only
 * the beneficiary's own consumption.
 */
import { addCentavos } from './money.ts';
import { computeOrder, type CartLine, type OrderTotals, type PricingSettings } from './order.ts';
import type { DiscountType, Product } from './types.ts';

export interface CartEntry extends CartLine {
  /** Stable key for UI lists; not saved. */
  key: string;
}

export interface Cart {
  entries: CartEntry[];
}

export const EMPTY_CART: Cart = { entries: [] };
export const CUSTOM_ITEM_NAME = 'Custom item';
export const MAX_QTY = 999;

const clampQty = (qty: number): number => Math.min(MAX_QTY, Math.max(0, Math.floor(qty)));

/** Two entries are the same item when product, name and price all match. */
function sameItem(a: CartLine, b: CartLine): boolean {
  return a.productId === b.productId && a.productName === b.productName && a.unitPriceCentavos === b.unitPriceCentavos;
}

function replace(cart: Cart, key: string, next: CartEntry[]): Cart {
  return { entries: cart.entries.flatMap((e) => (e.key === key ? next : [e])) };
}

/** Adds `qty` of a product to its unmarked entry (creating one if needed). */
export function addProductToCart(cart: Cart, product: Product, qty: number, newKey: () => string): Cart {
  const line: CartLine = {
    productId: product.id,
    productName: product.name,
    unitPriceCentavos: product.priceCentavos,
    qty: clampQty(qty),
    discountType: 'none',
  };
  if (line.qty === 0) return cart;
  const existing = cart.entries.find((e) => e.discountType === 'none' && sameItem(e, line));
  if (existing) return setQty(cart, existing.key, existing.qty + line.qty);
  return { entries: [...cart.entries, { ...line, key: newKey() }] };
}

export interface CustomItemInput {
  name?: string;
  priceCentavos: number;
  qty: number;
}

/** A one-off item not on the menu. Always its own entry. */
export function addCustomItem(cart: Cart, input: CustomItemInput, newKey: () => string): Cart {
  const qty = clampQty(input.qty);
  if (qty === 0) return cart;
  const entry: CartEntry = {
    key: newKey(),
    productName: input.name?.trim() || CUSTOM_ITEM_NAME,
    unitPriceCentavos: input.priceCentavos,
    qty,
    discountType: 'none',
  };
  return { entries: [...cart.entries, entry] };
}

/** Sets an entry's quantity; 0 or less removes it. */
export function setQty(cart: Cart, key: string, qty: number): Cart {
  const q = clampQty(qty);
  return {
    entries: cart.entries.flatMap((e) => (e.key !== key ? [e] : q === 0 ? [] : [{ ...e, qty: q }])),
  };
}

export function removeEntry(cart: Cart, key: string): Cart {
  return setQty(cart, key, 0);
}

/**
 * Unmarked quantity of a product, i.e. what the grid's long-press edits.
 * (Marked units belong to a beneficiary and are edited in checkout.)
 */
export function unmarkedQtyOf(cart: Cart, productId: string): number {
  return cart.entries.filter((e) => e.productId === productId && e.discountType === 'none').reduce((n, e) => n + e.qty, 0);
}

/** Sets the unmarked quantity of a product exactly (long-press "set quantity"). */
export function setProductQty(cart: Cart, product: Product, qty: number, newKey: () => string): Cart {
  const entry = cart.entries.find((e) => e.productId === product.id && e.discountType === 'none');
  if (entry) return setQty(cart, entry.key, qty);
  return addProductToCart(cart, product, qty, newKey);
}

/**
 * Marks one unit of an entry as senior/PWD (splitting it off if qty > 1),
 * changes the type of an already-marked entry, or unmarks it ('none'),
 * merging back into the matching unmarked entry.
 */
export function markEntry(cart: Cart, key: string, type: DiscountType, newKey: () => string): Cart {
  const entry = cart.entries.find((e) => e.key === key);
  if (!entry || entry.discountType === type) return cart;

  if (type === 'none') {
    const sibling = cart.entries.find((e) => e.key !== key && e.discountType === 'none' && sameItem(e, entry));
    if (sibling) {
      const merged = setQty(cart, sibling.key, sibling.qty + entry.qty);
      return removeEntry(merged, key);
    }
    return replace(cart, key, [{ ...entry, discountType: 'none' }]);
  }

  if (entry.discountType !== 'none' || entry.qty === 1) {
    return replace(cart, key, [{ ...entry, discountType: type }]);
  }
  // Split one unit off an unmarked entry.
  return replace(cart, key, [
    { ...entry, qty: entry.qty - 1 },
    { ...entry, key: newKey(), qty: 1, discountType: type },
  ]);
}

export function cartUnits(cart: Cart): number {
  return cart.entries.reduce((n, e) => n + e.qty, 0);
}

export function cartLines(cart: Cart): CartLine[] {
  return cart.entries.map((e): CartLine => ({
    ...(e.productId !== undefined ? { productId: e.productId } : {}),
    productName: e.productName,
    unitPriceCentavos: e.unitPriceCentavos,
    qty: e.qty,
    discountType: e.discountType,
  }));
}

export function cartTotals(cart: Cart, pricing?: PricingSettings): OrderTotals {
  return computeOrder(cartLines(cart), pricing);
}

export function hasMarkedLines(cart: Cart): boolean {
  return cart.entries.some((e) => e.discountType !== 'none');
}

/** Gross of the cart without running full validation (for the sticky bar). */
export function cartGross(cart: Cart): number {
  return addCentavos(...cart.entries.map((e) => e.unitPriceCentavos * e.qty));
}

/** Keeps a restored cart sane (e.g. from session storage). */
export function isCart(v: unknown): v is Cart {
  if (typeof v !== 'object' || v === null || !Array.isArray((v as Cart).entries)) return false;
  return (v as Cart).entries.every(
    (e) =>
      typeof e === 'object' &&
      e !== null &&
      typeof e.key === 'string' &&
      typeof e.productName === 'string' &&
      Number.isSafeInteger(e.unitPriceCentavos) &&
      e.unitPriceCentavos >= 0 &&
      Number.isSafeInteger(e.qty) &&
      e.qty >= 1 &&
      (e.discountType === 'none' || e.discountType === 'senior' || e.discountType === 'pwd'),
  );
}
