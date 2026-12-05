/** Products repository. Products are hidden, never deleted. */
import {
  ProductError,
  businessesNeedingCategory,
  createProduct,
  withPrice,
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

/** Adds a new category to the businesses that sell these products (F2-08). Call inside a transaction with db.businesses. */
async function keepCategories(db: TalaKitaDB, products: readonly Product[], deps: Deps): Promise<void> {
  const now = deps.now();
  const changed = businessesNeedingCategory(await db.businesses.toArray(), products);
  if (changed.length > 0) await db.businesses.bulkPut(changed.map((b) => ({ ...b, updatedAt: now })));
}

export async function addProduct(db: TalaKitaDB, input: ProductInput, deps: Deps = systemDeps): Promise<Product> {
  return db.transaction('rw', [db.products, db.businesses], async () => {
    const product = createProduct(input, {
      now: deps.now(),
      newId: deps.newId,
      sortOrder: nextSortOrder(await db.products.toArray()),
    });
    await db.products.add(product);
    await keepCategories(db, [product], deps);
    return product;
  });
}

/** Adds several products at once (starter template, CSV import), in list order after the current menu. */
export async function addProducts(db: TalaKitaDB, inputs: readonly ProductInput[], deps: Deps = systemDeps): Promise<Product[]> {
  return db.transaction('rw', [db.products, db.businesses], async () => {
    const start = nextSortOrder(await db.products.toArray());
    const now = deps.now();
    const products = inputs.map((input, i) => createProduct(input, { now, newId: deps.newId, sortOrder: start + i }));
    await db.products.bulkAdd(products);
    await keepCategories(db, products, deps);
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
  return db.transaction('rw', [db.products, db.businesses], async () => {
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
  /** The business the CSV prices are for (v4: the current one). Default: where each product is sold. */
  businessId?: string,
): Promise<{ added: number; updated: number }> {
  return db.transaction('rw', [db.products, db.businesses], async () => {
    await addProducts(db, plan.toAdd.map((r) => (businessId ? { ...r, businessId } : r)), deps);
    let updated = 0;
    for (const u of plan.toUpdate) {
      const before = await db.products.get(u.id);
      if (!before) continue;
      const after = await updateProduct(db, u.id, { perBusiness: withPrice(before.perBusiness, u.priceCentavos, businessId), active: u.active }, deps);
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
  return db.transaction('rw', [db.products, db.businesses], async () => {
    const current = await db.products.get(id);
    if (!current) throw new ProductError('product not found');
    const next = editProduct(current, patch, deps.now());
    if (next !== current) {
      await db.products.put(next);
      await keepCategories(db, [next], deps);
    }
    return next;
  });
}

/**
 * Changes a product's price: at one business, or (none given) at every
 * business that sells it. Confirms the price (clears Check price).
 */
export async function repriceProduct(
  db: TalaKitaDB,
  id: string,
  priceCentavos: number,
  deps: Deps = systemDeps,
  businessId?: string,
): Promise<Product> {
  return db.transaction('rw', [db.products, db.businesses], async () => {
    const current = await db.products.get(id);
    if (!current) throw new ProductError('product not found');
    return updateProduct(db, id, { perBusiness: withPrice(current.perBusiness, priceCentavos, businessId) }, deps);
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
