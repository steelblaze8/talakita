/** Products repository. Products are hidden, never deleted. */
import {
  ProductError,
  createProduct,
  editProduct,
  nextSortOrder,
  reorderProducts,
  sortProducts,
  type MenuCsvPlan,
  type Product,
  type ProductInput,
  type ProductPatch,
} from '../domain/index.ts';
import { systemDeps, type Deps, type TalaKitaDB } from './db.ts';

/** Menu order. Hidden products only when asked (Products screen). */
export async function listProducts(db: TalaKitaDB, opts: { includeHidden?: boolean } = {}): Promise<Product[]> {
  const all = await db.products.toArray();
  return sortProducts(opts.includeHidden ? all : all.filter((p) => p.active));
}

export async function getProduct(db: TalaKitaDB, id: string): Promise<Product | undefined> {
  return db.products.get(id);
}

export async function addProduct(db: TalaKitaDB, input: ProductInput, deps: Deps = systemDeps): Promise<Product> {
  return db.transaction('rw', db.products, async () => {
    const product = createProduct(input, {
      now: deps.now(),
      newId: deps.newId,
      sortOrder: nextSortOrder(await db.products.toArray()),
    });
    await db.products.add(product);
    return product;
  });
}

/** Adds several products at once (starter template, CSV import), in list order after the current menu. */
export async function addProducts(db: TalaKitaDB, inputs: readonly ProductInput[], deps: Deps = systemDeps): Promise<Product[]> {
  return db.transaction('rw', db.products, async () => {
    const start = nextSortOrder(await db.products.toArray());
    const now = deps.now();
    const products = inputs.map((input, i) => createProduct(input, { now, newId: deps.newId, sortOrder: start + i }));
    await db.products.bulkAdd(products);
    return products;
  });
}

/**
 * First-run seed (DECISIONS D41): adds the products only when this phone has
 * none at all, hidden ones included, checked inside the same transaction. A
 * second launch, a reload, or a phone the seller already edited is never
 * touched. Returns what was added ([] when the table wasn't empty).
 */
export async function addProductsIfEmpty(
  db: TalaKitaDB,
  inputs: readonly ProductInput[],
  deps: Deps = systemDeps,
): Promise<Product[]> {
  return db.transaction('rw', db.products, async () => {
    if ((await db.products.count()) > 0) return [];
    return addProducts(db, inputs, deps);
  });
}

/** "Price is correct" (HANDOFF_v2 §3.3). */
export function confirmPrice(db: TalaKitaDB, id: string, deps: Deps = systemDeps): Promise<Product> {
  return updateProduct(db, id, { needsPriceReview: false }, deps);
}

/** Saves a reviewed CSV import plan in one transaction; all or nothing. */
export async function applyMenuCsv(
  db: TalaKitaDB,
  plan: MenuCsvPlan,
  deps: Deps = systemDeps,
): Promise<{ added: number; updated: number }> {
  return db.transaction('rw', db.products, async () => {
    await addProducts(db, plan.toAdd, deps);
    let updated = 0;
    for (const u of plan.toUpdate) {
      const before = await db.products.get(u.id);
      const after = await updateProduct(db, u.id, { priceCentavos: u.priceCentavos, active: u.active }, deps);
      if (after !== before) updated += 1;
    }
    return { added: plan.toAdd.length, updated };
  });
}

export async function updateProduct(
  db: TalaKitaDB,
  id: string,
  patch: ProductPatch,
  deps: Deps = systemDeps,
): Promise<Product> {
  return db.transaction('rw', db.products, async () => {
    const current = await db.products.get(id);
    if (!current) throw new ProductError('product not found');
    const next = editProduct(current, patch, deps.now());
    if (next !== current) await db.products.put(next);
    return next;
  });
}

export function setProductActive(db: TalaKitaDB, id: string, active: boolean, deps: Deps = systemDeps): Promise<Product> {
  return updateProduct(db, id, { active }, deps);
}

/** Saves a new menu order; returns how many products moved. */
export async function reorder(db: TalaKitaDB, orderedIds: readonly string[], deps: Deps = systemDeps): Promise<number> {
  return db.transaction('rw', db.products, async () => {
    const changed = reorderProducts(await db.products.toArray(), orderedIds, deps.now());
    await db.products.bulkPut(changed);
    return changed.length;
  });
}
