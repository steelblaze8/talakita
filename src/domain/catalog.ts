/**
 * Per-business catalog (specs/v4 F2-01, F2-02, F2-05, F2-07, F2-11): one
 * shared product table; each business has its own availability and base
 * price; option groups and their deltas are shared.
 */
import { assertCentavos, centavosToDisplay, centavosToShort } from './money.ts';
import { displayNameFor, priceRange, unitPriceFor, type OptionSelection } from './options.ts';
import { sortProducts } from './product.ts';
import type { BusinessOffer, PricedProduct, Product, SelectedOption } from './types.ts';

export class CatalogError extends Error {
  override name = 'CatalogError';
}

/** Shown on a business's menu: not hidden overall, and available there (F2-01). */
export function isOnMenu(p: Pick<Product, 'active' | 'perBusiness'>, businessId: string): boolean {
  return p.active && p.perBusiness[businessId]?.available === true;
}

/**
 * A business's menu: products on it, by the business's category order, then
 * sortOrder, then name (F2-01, F2-05). Categories the business doesn't list
 * come last, in the order they first appear (as menus were ordered before v4).
 */
export function menuFor<T extends Product>(products: readonly T[], businessId: string, categories: readonly string[]): T[] {
  const on = sortProducts(products.filter((p) => isOnMenu(p, businessId)));
  const unlisted = [...new Set(on.map((p) => p.category))].filter((c) => !categories.includes(c));
  const rank = (c: string) => {
    const i = categories.indexOf(c);
    return i === -1 ? categories.length + unlisted.indexOf(c) : i;
  };
  return on.sort((a, b) => rank(a.category) - rank(b.category) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Category tabs after "All": the business's categories that have a product, then any others in menu order (F2-05). */
export function menuCategories(menu: readonly Pick<Product, 'category'>[], categories: readonly string[]): string[] {
  const used = new Set(menu.map((p) => p.category));
  const listed = categories.filter((c) => used.has(c));
  const extra = [...new Set(menu.map((p) => p.category))].filter((c) => !categories.includes(c));
  return [...listed, ...extra];
}

function offer(p: Pick<Product, 'perBusiness'>, businessId: string): BusinessOffer {
  const o = p.perBusiness[businessId];
  if (!o?.available) throw new CatalogError(`not sold at ${businessId}`);
  return o;
}

/** Base price at the business plus the chosen options' deltas (F2-02). */
export function unitPrice(p: Pick<Product, 'perBusiness' | 'optionGroups'>, businessId: string, sel: OptionSelection): number {
  return unitPriceFor({ priceCentavos: offer(p, businessId).priceCentavos, optionGroups: p.optionGroups }, sel);
}

/** Cheapest and dearest unit price at the business ("from ₱69", F2-06). */
export function priceRangeAt(p: Pick<Product, 'perBusiness' | 'optionGroups'>, businessId: string): { min: number; max: number } {
  return priceRange({ priceCentavos: offer(p, businessId).priceCentavos, optionGroups: p.optionGroups });
}

const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The name to show on this menu: with its category when another product on the
 * menu has the same name in a different category, "Dark Choco (Milk Tea)" (F2-07).
 */
export function menuName(p: Pick<Product, 'id' | 'name' | 'category'>, menu: readonly Pick<Product, 'id' | 'name' | 'category'>[]): string {
  const name = p.name.trim();
  const clash = menu.some((o) => o.id !== p.id && key(o.name) === key(name) && o.category !== p.category);
  return clash ? `${name} (${p.category})` : name;
}

/** Cart, slip, history and CSV name: menu name plus the chosen options, "Dark Choco (Milk Tea) – 700mL" (F2-07). */
export function displayName(
  p: Pick<Product, 'id' | 'name' | 'category'>,
  snapshot: readonly SelectedOption[],
  menu: readonly Pick<Product, 'id' | 'name' | 'category'>[],
): string {
  return displayNameFor(menuName(p, menu), snapshot);
}

/**
 * Changes a product's availability and/or price at one business only (F2-11).
 * Selling at a new business needs a price there. Returns the same object when
 * nothing changes.
 */
export function setOffer(p: Product, businessId: string, change: Partial<BusinessOffer>, now: string): Product {
  if (change.priceCentavos !== undefined) {
    assertCentavos(change.priceCentavos, 'price');
    if (change.priceCentavos < 0) throw new CatalogError('price cannot be negative');
  }
  const current = p.perBusiness[businessId];
  if (!current && change.priceCentavos === undefined) throw new CatalogError(`a price at ${businessId} is needed to sell it there`);
  const next: BusinessOffer = {
    available: change.available ?? current?.available ?? true,
    priceCentavos: change.priceCentavos ?? current!.priceCentavos,
  };
  if (current && current.available === next.available && current.priceCentavos === next.priceCentavos) return p;
  return { ...p, perBusiness: { ...p.perBusiness, [businessId]: next }, updatedAt: now };
}

/**
 * A business's menu ready for the order screen and cart: each product carries
 * that business's base price and its menu name, so the existing cart and option
 * rules price and name lines for the right business (F1-03, F2-02, F2-07).
 */
export function pricedMenu<T extends Product>(products: readonly T[], businessId: string, categories: readonly string[]): (T & PricedProduct)[] {
  const menu = menuFor(products, businessId, categories);
  return menu.map((p) => ({ ...p, priceCentavos: p.perBusiness[businessId]!.priceCentavos, name: menuName(p, menu) }));
}

/** Lowercase, no accents, single spaces: "  Piña " → "pina". */
export const searchKey = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The menu items whose name contains the query, ignoring case and accents ("pina" finds "Piña", F2-10). Empty query: the whole menu. */
export function searchMenu<T extends Pick<Product, 'name'>>(menu: readonly T[], query: string): T[] {
  const q = searchKey(query);
  return q ? menu.filter((p) => searchKey(p.name).includes(q)) : [...menu];
}

/**
 * The price on a grid tile (F2-06, F14-07), for a product from pricedMenu: "from ₱69"
 * for a product with options (there's a choice to make), else its price.
 */
export function tilePrice(p: Pick<PricedProduct, 'priceCentavos' | 'optionGroups'>): string {
  const { min } = priceRange(p);
  return p.optionGroups.length > 0 ? `from ${centavosToShort(min)}` : centavosToShort(min);
}

/**
 * Businesses that need a product's category added to their list: a category
 * typed for a new product joins the end of each business that sells it (F2-08).
 */
export function businessesNeedingCategory<B extends { id: string; categories: string[] }>(
  businesses: readonly B[],
  products: readonly Pick<Product, 'category' | 'perBusiness'>[],
): B[] {
  return businesses.flatMap((b) => {
    const missing = [...new Set(products.filter((p) => p.perBusiness[b.id]?.available && !b.categories.includes(p.category)).map((p) => p.category))];
    return missing.length > 0 ? [{ ...b, categories: [...b.categories, ...missing] }] : [];
  });
}

/** A product's base price: at `businessId` if given, else where it is first sold (else its first listed price, else 0). */
export function basePrice(p: Pick<Product, 'perBusiness'>, businessId?: string): number {
  if (businessId !== undefined) return p.perBusiness[businessId]?.priceCentavos ?? 0;
  const offers = Object.values(p.perBusiness);
  return (offers.find((o) => o.available) ?? offers[0])?.priceCentavos ?? 0;
}

/** Offers with a new price: at one business, or (none given) at every business that sells it. */
export function withPrice(perBusiness: Readonly<Record<string, BusinessOffer>>, priceCentavos: number, businessId?: string): Record<string, BusinessOffer> {
  if (businessId !== undefined) return { ...perBusiness, [businessId]: { available: perBusiness[businessId]?.available ?? true, priceCentavos } };
  return Object.fromEntries(Object.entries(perBusiness).map(([b, o]) => [b, o.available ? { ...o, priceCentavos } : o]));
}

/** "₱89.00", "₱89.00 – ₱129.00" with options, or per business when sold at more than one: "Grumpy's ₱45.00 · Food Stall ₱50.00". */
export function priceSummary(p: Pick<Product, 'perBusiness' | 'optionGroups'>, businesses: readonly { id: string; label: string }[]): string {
  const text = (price: number) => {
    const { min, max } = priceRange({ priceCentavos: price, optionGroups: p.optionGroups });
    return min === max ? centavosToDisplay(min) : `${centavosToDisplay(min)} – ${centavosToDisplay(max)}`;
  };
  const order = (id: string) => {
    const i = businesses.findIndex((b) => b.id === id);
    return i === -1 ? businesses.length : i;
  };
  const sold = Object.entries(p.perBusiness)
    .filter(([, o]) => o.available)
    .sort(([a], [b]) => order(a) - order(b));
  if (sold.length === 0) return 'Not sold anywhere';
  if (sold.length === 1) return text(sold[0]![1].priceCentavos);
  return sold.map(([b, o]) => `${businesses.find((x) => x.id === b)?.label ?? b} ${text(o.priceCentavos)}`).join(' · ');
}

/** Visible products whose price still needs checking ("Check price", F7-05: never seeded ones). */
export function countPricesToCheck(products: readonly Pick<Product, 'needsPriceReview' | 'active'>[]): number {
  return products.filter((p) => p.needsPriceReview && p.active).length;
}
