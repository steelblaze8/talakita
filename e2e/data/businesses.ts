/**
 * The owner's two businesses for seeded tests (specs/v4 F1). A seeded test
 * defines its own menu, so each business's category list is the categories of
 * the test's products sold there, in product order (the real seed's categories
 * would reorder a test menu's tabs). The real menus are in REAL_MENU.
 */
import { readFileSync } from 'node:fs';
import { isOnMenu, listCategories, menuSeed, parseSeedMenu, type Business, type Product } from '../../src/domain/index.ts';

const raw: unknown = JSON.parse(readFileSync(new URL('../../src/seed/seed-menu-v4.json', import.meta.url), 'utf8'));
export const SEED_MENU = parseSeedMenu(raw);
const CREATED = '2026-01-01T00:00:00.000Z';

/** The owner's real menus (37 at Grumpy's, 5 at the Food Stall), as the seed loader saves them. */
export const REAL_MENU: Product[] = menuSeed(SEED_MENU, CREATED);

/** The two businesses, with categories matching `products` (or the seed's when they are the real menus). */
export function businessesFor(products: readonly Product[]): Business[] {
  const real = products.length > 0 && products.every((p) => p.templateKey && REAL_MENU.some((r) => r.templateKey === p.templateKey));
  return SEED_MENU.businesses.map((b) => ({
    ...b,
    categories: real ? b.categories : listCategories(products.filter((p) => isOnMenu(p, b.id))),
    createdAt: CREATED,
    updatedAt: CREATED,
  }));
}
