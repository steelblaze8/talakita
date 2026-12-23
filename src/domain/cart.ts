/**
 * The cart before it becomes an order (HANDOFF §6.2, §6.3). Pure, immutable
 * operations; the UI keeps the current Cart in state.
 *
 * Senior/PWD marking is per unit: marking one unit of "Pancit ×3" splits it
 * into "Pancit ×1 (senior)" + "Pancit ×2", because the discount covers only
 * the beneficiary's own consumption.
 */
import { sumCentavos } from './money.ts';
import { computeOrder, type CartLine, type OrderTotals, type PricingSettings } from './order.ts';
import {
  OptionError,
  displayNameFor,
  hasOptions,
  selectionKey,
  selectionProblems,
  selectionSnapshot,
  unitPriceFor,
  type OptionSelection,
} from './options.ts';
import { cleanNote, noteField } from './note.ts';
import type { DiscountType, PricedProduct } from './types.ts';

export interface CartEntry extends CartLine {
  /** Stable key for UI lists; not saved. */
  key: string;
  /** Sorted chosen option ids (part of the merge key); absent for simple and custom items. Not saved. */
  optionIds?: string[];
}

export interface Cart {
  entries: CartEntry[];
  /**
   * Keys of entries in the order they were last added to, most recent last
   * (HANDOFF_v3 E6: the Repeat-last stepper works on the top one). Adding
   * moves a key to the top; removing an entry drops it; changing a quantity
   * in checkout doesn't reorder. Not saved with the order.
   */
  recent?: string[];
}

/** A line the stepper's − removed, kept so Undo can put it back where it was. */
export interface RemovedLine {
  entry: CartEntry;
  /** Its position in entries before it was removed. */
  index: number;
}

export const EMPTY_CART: Cart = { entries: [] };
export const CUSTOM_ITEM_NAME = 'Custom item';
export const MAX_QTY = 999;

const clampQty = (qty: number): number => Math.min(MAX_QTY, Math.max(0, Math.floor(qty)));

const optionKey = (e: Pick<CartEntry, 'optionIds'>): string => (e.optionIds ?? []).join('|');

/**
 * Two entries are the same item when product, name, price and chosen options
 * all match (HANDOFF_v2 §2.4; discount type is compared by the callers).
 * Price is part of it so a menu price change mid-sale starts a new line.
 */
function sameItem(a: CartEntry, b: Omit<CartEntry, 'key'>): boolean {
  return (
    a.productId === b.productId &&
    a.productName === b.productName &&
    a.unitPriceCentavos === b.unitPriceCentavos &&
    optionKey(a) === optionKey(b) &&
    a.note === b.note // specs/v4 F11-02: "no egg" stays its own line
  );
}

/** Moves key to the top of the recent stack. */
function touch(cart: Cart, key: string): Cart {
  return { ...cart, recent: [...(cart.recent ?? []).filter((k) => k !== key), key] };
}

function replace(cart: Cart, key: string, next: CartEntry[]): Cart {
  return { ...cart, entries: cart.entries.flatMap((e) => (e.key === key ? next : [e])) };
}

/** Adds an unmarked line, merging into a matching unmarked entry; remembers it as the last added. */
function addLine(cart: Cart, line: Omit<CartEntry, 'key'>, newKey: () => string): Cart {
  if (line.qty === 0) return cart;
  const existing = cart.entries.find((e) => e.discountType === 'none' && sameItem(e, line));
  if (existing) return touch(setQty(cart, existing.key, existing.qty + line.qty), existing.key);
  const key = newKey();
  return touch({ ...cart, entries: [...cart.entries, { ...line, key }] }, key);
}

/** Adds `qty` of a simple product to its unmarked entry (creating one if needed). */
export function addProductToCart(cart: Cart, product: PricedProduct, qty: number, newKey: () => string): Cart {
  return addLine(
    cart,
    {
      productId: product.id,
      productName: product.name,
      unitPriceCentavos: product.priceCentavos,
      qty: clampQty(qty),
      discountType: 'none',
    },
    newKey,
  );
}

/**
 * Adds a product with chosen options (HANDOFF_v2 §2). Throws OptionError when
 * the selection isn't valid (missing required group, hidden option, …).
 * With no option groups this is exactly addProductToCart.
 */
export function addConfiguredToCart(
  cart: Cart,
  product: PricedProduct,
  selection: OptionSelection,
  qty: number,
  newKey: () => string,
): Cart {
  if (!hasOptions(product)) return addProductToCart(cart, product, qty, newKey);
  const problems = selectionProblems(product, selection);
  if (problems.length > 0) throw new OptionError(problems.join('; '));
  const selectedOptions = selectionSnapshot(product, selection);
  return addLine(
    cart,
    {
      productId: product.id,
      productName: product.name,
      unitPriceCentavos: unitPriceFor(product, selection),
      qty: clampQty(qty),
      discountType: 'none',
      selectedOptions,
      displayName: displayNameFor(product.name, selectedOptions),
      optionIds: selectionKey(selection),
    },
    newKey,
  );
}

/**
 * The line the Repeat-last stepper works on: the most recently added entry
 * still in the cart, else the last entry (e.g. a cart restored without a
 * stack). Undefined only when the cart is empty.
 */
export function lastAddedEntry(cart: Cart): CartEntry | undefined {
  for (const key of [...(cart.recent ?? [])].reverse()) {
    const entry = cart.entries.find((e) => e.key === key);
    if (entry) return entry;
  }
  return cart.entries.at(-1);
}

/**
 * Stepper +: one more of the last line, exactly as it is (same product,
 * options, price and discount type). Unchanged when the cart is empty.
 */
export function increaseLast(cart: Cart): Cart {
  const last = lastAddedEntry(cart);
  if (!last) return cart;
  return touch(setQty(cart, last.key, last.qty + 1), last.key);
}

/**
 * Stepper −: one fewer of the last line. At ×1 the line is removed (and drops
 * off the stack, so the stepper moves to the previous line); 
emoved lets
 * Undo restore it.
 */
export function decreaseLast(cart: Cart): { cart: Cart; removed?: RemovedLine } {
  const last = lastAddedEntry(cart);
  if (!last) return { cart };
  if (last.qty > 1) return { cart: setQty(cart, last.key, last.qty - 1) };
  const index = cart.entries.findIndex((e) => e.key === last.key);
  return { cart: setQty(cart, last.key, 0), removed: { entry: last, index } };
}

/**
 * Undo of a stepper removal: the line comes back with its quantity, at its old
 * position, as the stepper's line again. If the same line was added again in
 * the meantime, the quantities merge instead of making a duplicate.
 */
export function undoRemoval(cart: Cart, removed: RemovedLine): Cart {
  const { entry } = removed;
  const twin = cart.entries.find((e) => e.discountType === entry.discountType && sameItem(e, entry));
  if (twin) return touch(setQty(cart, twin.key, twin.qty + entry.qty), twin.key);
  const at = Math.min(Math.max(0, removed.index), cart.entries.length);
  const entries = [...cart.entries.slice(0, at), entry, ...cart.entries.slice(at)];
  return touch({ ...cart, entries }, entry.key);
}

/** The name to show for a cart line: displayName when options were chosen. */
export const entryName = (e: Pick<CartLine, 'displayName' | 'productName'>): string => e.displayName || e.productName;

const DISCOUNT_LABEL: Record<DiscountType, string> = { none: '', senior: ' (Senior)', pwd: ' (PWD)' };

/** The stepper's name for a line: its display name, plus the discount when marked ("Pancit (Senior)"). */
export const stepperName = (e: Pick<CartLine, 'displayName' | 'productName' | 'discountType'>): string =>
  entryName(e) + DISCOUNT_LABEL[e.discountType];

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
  return touch({ ...cart, entries: [...cart.entries, entry] }, entry.key);
}

/** Sets an entry's quantity; 0 or less removes it. */
export function setQty(cart: Cart, key: string, qty: number): Cart {
  const q = clampQty(qty);
  const entries = cart.entries.flatMap((e) => (e.key !== key ? [e] : q === 0 ? [] : [{ ...e, qty: q }]));
  if (q > 0 || cart.recent === undefined) return { ...cart, entries };
  return { ...cart, entries, recent: cart.recent.filter((k) => k !== key) };
}

export function removeEntry(cart: Cart, key: string): Cart {
  return setQty(cart, key, 0);
}

/**
 * Unmarked quantity of a product, i.e. what the grid's long-press edits.
 * (Marked units belong to a beneficiary and are edited in checkout.)
 */
export function unmarkedQtyOf(cart: Cart, productId: string): number {
  return cart.entries.filter((e) => e.productId === productId && e.discountType === 'none' && !e.note).reduce((n, e) => n + e.qty, 0);
}

/**
 * Sets the unmarked quantity of a simple product exactly (long-press "set
 * quantity"). Products with options use addConfiguredToCart instead.
 */
export function setProductQty(cart: Cart, product: PricedProduct, qty: number, newKey: () => string): Cart {
  const entry = cart.entries.find((e) => e.productId === product.id && e.discountType === 'none' && !e.optionIds?.length && !e.note);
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

/**
 * Sets a line's note, or removes it with an empty one (specs/v4 F11-01). A
 * line that then matches another (same item, marking and note) merges into it.
 */
export function setEntryNote(cart: Cart, key: string, note: string): Cart {
  const entry = cart.entries.find((e) => e.key === key);
  const text = cleanNote(note);
  if (!entry || entry.note === text) return cart;
  const { note: _old, ...rest } = entry;
  const next: CartEntry = { ...rest, ...noteField(text) };
  const twin = cart.entries.find((e) => e.key !== key && e.discountType === next.discountType && sameItem(e, next));
  // Custom items are always their own line, and marked lines are counted one person at a time.
  if (twin && next.discountType === 'none' && next.productId !== undefined) {
    return removeEntry(setQty(cart, twin.key, twin.qty + entry.qty), key);
  }
  return replace(cart, key, [next]);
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
    ...(e.selectedOptions?.length ? { selectedOptions: e.selectedOptions } : {}),
    ...(e.displayName ? { displayName: e.displayName } : {}),
    ...noteField(e.note),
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
  return sumCentavos(cart.entries.map((e) => e.unitPriceCentavos * e.qty));
}

/** Keeps a restored cart sane (e.g. from session storage). */
export function isCart(v: unknown): v is Cart {
  if (typeof v !== 'object' || v === null || !Array.isArray((v as Cart).entries)) return false;
  const recent = (v as Cart).recent;
  if (recent !== undefined && !(Array.isArray(recent) && recent.every((k) => typeof k === 'string'))) return false;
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
      (e.discountType === 'none' || e.discountType === 'senior' || e.discountType === 'pwd') &&
      (e.optionIds === undefined || (Array.isArray(e.optionIds) && e.optionIds.every((id) => typeof id === 'string'))) &&
      (e.selectedOptions === undefined || Array.isArray(e.selectedOptions)) &&
      (e.displayName === undefined || typeof e.displayName === 'string') &&
      (e.note === undefined || typeof e.note === 'string'),
  );
}
