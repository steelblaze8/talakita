/**
 * Product (menu) rules (HANDOFF §4, §6.7). Products are never deleted, only
 * hidden, so old orders keep their snapshots.
 */
import { assertCentavos } from './money.ts';
import { cleanOptionGroups } from './options.ts';
import type { BusinessOffer, Product } from './types.ts';

export class ProductError extends Error {
  override name = 'ProductError';
}

export const DEFAULT_CATEGORY = 'Other';

/** The business a fresh install opens on, and where a product goes when none is given (F7-01). */
export const DEFAULT_BUSINESS_ID = 'grumpys';
/** Where pre-v4 data belongs: the stall was the only business before (F6-02, F6-03). */
export const LEGACY_BUSINESS_ID = 'stall';


export const MAX_PRODUCT_NAME = 60;
export const MAX_CATEGORY_NAME = 30;

export interface ProductInput {
  name: string;
  /** Where it is sold and at what price, per business (F2-08). At least one must be available. */
  offers?: Record<string, BusinessOffer>;
  /**
   * Shorthand for one business (templates, CSV import, custom items): sold at
   * businessId (default DEFAULT_BUSINESS_ID) for priceCentavos. Ignored when offers is given.
   */
  priceCentavos?: number;
  businessId?: string;
  icon?: string;
  category?: string;
  /** Validated with cleanOptionGroups. Default [] (simple product). */
  optionGroups?: Product['optionGroups'];
  /** True for products saved from a starter template with an unconfirmed price (E5). */
  needsPriceReview?: boolean;
  templateKey?: string;
  /** Default true. False = saved hidden (e.g. CSV import with active=no). */
  active?: boolean;
}

function cleanName(name: string): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) throw new ProductError('product name is required');
  if (n.length > MAX_PRODUCT_NAME) throw new ProductError(`product name is longer than ${MAX_PRODUCT_NAME} characters`);
  return n;
}

function cleanCategory(category: string | undefined): string {
  const c = (category ?? '').trim().replace(/\s+/g, ' ');
  if (c.length > MAX_CATEGORY_NAME) throw new ProductError(`category is longer than ${MAX_CATEGORY_NAME} characters`);
  return c || DEFAULT_CATEGORY;
}

function cleanPrice(priceCentavos: number): number {
  assertCentavos(priceCentavos, 'price');
  if (priceCentavos < 0) throw new ProductError('price cannot be negative');
  return priceCentavos;
}

/** Valid prices, and sold at one business at least (F2-08). */
export function cleanOffers(offers: Readonly<Record<string, BusinessOffer>>): Record<string, BusinessOffer> {
  const clean = Object.fromEntries(
    Object.entries(offers).map(([b, o]) => [b, { available: o.available, priceCentavos: cleanPrice(o.priceCentavos) }]),
  );
  if (!Object.values(clean).some((o) => o.available)) throw new ProductError('Tick at least one business that sells it.');
  return clean;
}

function offersOf(input: ProductInput): Record<string, BusinessOffer> {
  if (input.offers) return cleanOffers(input.offers);
  if (input.priceCentavos === undefined) throw new ProductError('Tick at least one business that sells it.');
  return { [input.businessId ?? DEFAULT_BUSINESS_ID]: { available: true, priceCentavos: cleanPrice(input.priceCentavos) } };
}

const cleanIcon = (icon: string | undefined) => icon?.trim().slice(0, 8) ?? '';

/** Next sortOrder: one after the current maximum (0 for an empty menu). */
export function nextSortOrder(products: readonly Pick<Product, 'sortOrder'>[]): number {
  return products.reduce((max, p) => Math.max(max, p.sortOrder + 1), 0);
}

export function createProduct(
  input: ProductInput,
  ctx: { now: string; newId: () => string; sortOrder: number },
): Product {
  const icon = cleanIcon(input.icon);
  return {
    id: ctx.newId(),
    name: cleanName(input.name),
    perBusiness: offersOf(input),
    ...(icon ? { icon } : {}),
    category: cleanCategory(input.category),
    sortOrder: ctx.sortOrder,
    active: input.active ?? true,
    optionGroups: cleanOptionGroups(input.optionGroups ?? []),
    needsPriceReview: input.needsPriceReview ?? false,
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

export type ProductPatch = Partial<
  Pick<Product, 'name' | 'perBusiness' | 'icon' | 'category' | 'active' | 'sortOrder' | 'optionGroups' | 'needsPriceReview'>
>;

/**
 * Returns the edited product, or the same object when nothing changed.
 * Editing a price confirms it (clears needsPriceReview, HANDOFF_v2 §3.3).
 * Option groups are validated with cleanOptionGroups (throws OptionError).
 * An empty icon removes it.
 */
export function editProduct(product: Product, patch: ProductPatch, now: string): Product {
  const perBusiness = patch.perBusiness !== undefined ? cleanOffers(patch.perBusiness) : product.perBusiness;
  const priceEdited = Object.entries(perBusiness).some(([b, o]) => product.perBusiness[b] && product.perBusiness[b].priceCentavos !== o.priceCentavos);
  const icon = patch.icon !== undefined ? cleanIcon(patch.icon) : product.icon;
  const { icon: _oldIcon, ...rest } = product;
  const next: Product = {
    ...rest,
    ...(icon ? { icon } : {}),
    perBusiness,
    ...(patch.name !== undefined ? { name: cleanName(patch.name) } : {}),
    ...(patch.category !== undefined ? { category: cleanCategory(patch.category) } : {}),
    ...(patch.active !== undefined ? { active: patch.active } : {}),
    ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
    ...(patch.optionGroups !== undefined ? { optionGroups: cleanOptionGroups(patch.optionGroups) } : {}),
    ...(patch.needsPriceReview !== undefined ? { needsPriceReview: patch.needsPriceReview } : {}),
    ...(priceEdited ? { needsPriceReview: false } : {}),
  };
  const keys: (keyof Product)[] = ['name', 'icon', 'category', 'active', 'sortOrder', 'needsPriceReview'];
  const changed =
    keys.some((k) => next[k] !== product[k]) ||
    JSON.stringify(next.optionGroups) !== JSON.stringify(product.optionGroups) ||
    JSON.stringify(next.perBusiness) !== JSON.stringify(product.perBusiness);
  return changed ? { ...next, updatedAt: now } : product;
}

/**
 * Applies a new order (ids first to last). Returns only products whose
 * sortOrder changed. Ids not listed keep their relative order after the listed ones.
 */
export function reorderProducts(products: readonly Product[], orderedIds: readonly string[], now: string): Product[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const listed = orderedIds.flatMap((id) => {
    const p = byId.get(id);
    return p ? [p] : [];
  });
  const listedIds = new Set(listed.map((p) => p.id));
  const rest = sortProducts(products.filter((p) => !listedIds.has(p.id)));
  return [...listed, ...rest].flatMap((p, i) => (p.sortOrder === i ? [] : [{ ...p, sortOrder: i, updatedAt: now }]));
}

/** Menu order: sortOrder, then name for ties. */
export function sortProducts<T extends Pick<Product, 'sortOrder' | 'name'>>(products: readonly T[]): T[] {
  return [...products].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Categories in menu order (first appearance by sortOrder). */
export function listCategories(products: readonly Product[]): string[] {
  return [...new Set(sortProducts(products).map((p) => p.category))];
}
