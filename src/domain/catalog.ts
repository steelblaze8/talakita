/**
 * Per-business catalog (specs/v4 F2-01, F2-02, F2-05, F2-07, F2-11): one
 * shared product table; each business has its own availability and base
 * price; option groups and their deltas are shared.
 */
import { assertCentavos, centavosToDisplay } from './money.ts';
import { displayNameFor, priceRange, unitPriceFor, type OptionSelection } from './options.ts';
import { mirrorPrice, sortProducts } from './product.ts';
import type { BusinessOffer, Product, SelectedOption } from './types.ts';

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
  const perBusiness = { ...p.perBusiness, [businessId]: next };
  return { ...p, perBusiness, priceCentavos: mirrorPrice(perBusiness), updatedAt: now };
}

/**
 * A business's menu ready for the order screen and cart: each product carries
 * that business's base price and its menu name, so the existing cart and option
 * rules price and name lines for the right business (F1-03, F2-02, F2-07).
 */
export function pricedMenu<T extends Product>(products: readonly T[], businessId: string, categories: readonly string[]): T[] {
  const menu = menuFor(products, businessId, categories);
  return menu.map((p) => ({ ...p, priceCentavos: p.perBusiness[businessId]!.priceCentavos, name: menuName(p, menu) }));
}

/** Lowercase, no accents, single spaces: "  Piña " → "pina". */
const searchKey = (s: string) =>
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
 * The price on a grid tile (F2-06), for a product from pricedMenu: "from ₱69.00"
 * for a product with options (there's a choice to make), else its price.
 */
export function tilePrice(p: Pick<Product, 'priceCentavos' | 'optionGroups'>): string {
  const { min } = priceRange(p);
  return p.optionGroups.length > 0 ? `from ${centavosToDisplay(min)}` : centavosToDisplay(min);
}
