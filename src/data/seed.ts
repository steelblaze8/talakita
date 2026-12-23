/**
 * The owner's two menus on this phone (specs/v4 F2-03, F2-04, F7-05). Seeding
 * is idempotent: products are matched by templateKey, and what the seller
 * edited or hid is never overwritten. Runs inside the v5 upgrade (db.ts); a
 * fresh install seeds at first launch (T3 businesses, T13 products).
 */
import { planSeed, sortProducts, withCurrentColor, type Business, type Product } from '../domain/index.ts';
import { SEED_MENU, systemDeps, type Deps, type TalaKitaDB } from './db.ts';

export interface SeedResult {
  businesses: number;
  added: number;
  updated: number;
}

/** Adds what the seed has and this phone lacks. */
export async function seedMenus(db: TalaKitaDB, deps: Deps = systemDeps): Promise<SeedResult> {
  return db.transaction('rw', [db.products, db.businesses], async () => {
    const plan = planSeed(SEED_MENU, { products: await db.products.toArray(), businesses: await db.businesses.toArray() }, deps.now());
    await db.businesses.bulkPut([...plan.businesses, ...plan.businessUpdates]);
    await db.products.bulkPut([...plan.update, ...plan.add]);
    return { businesses: plan.businesses.length, added: plan.add.length, updated: plan.update.length };
  });
}

/** Businesses in switcher order, in today's colours (F14-01). */
export async function listBusinesses(db: TalaKitaDB): Promise<Business[]> {
  return (await db.businesses.toArray()).map(withCurrentColor).sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

/** Active products sold at a business, in menu order (the per-business menu rules come in T2). */
export async function menuOf(db: TalaKitaDB, businessId: string): Promise<Product[]> {
  return sortProducts((await db.products.toArray()).filter((p) => p.active && p.perBusiness?.[businessId]?.available));
}
