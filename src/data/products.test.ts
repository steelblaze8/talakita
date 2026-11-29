import { describe, expect, it } from 'vitest';
import { ProductError, parseMenuCsv, planMenuCsv, productsFromTemplate } from '../domain/index.ts';
import { SEED_MENU } from '../templates/index.ts';
import { makeMilktea } from '../domain/testing/fixtures.ts';
import {
  addProduct,
  addProducts,
  addProductsIfEmpty,
  applyMenuCsv,
  confirmPrice,
  getProduct,
  listProducts,
  reorder,
  setProductActive,
  updateProduct,
} from './products.ts';
import { freshDb, testDeps } from './testing/setup.ts';

async function menu() {
  const db = freshDb();
  const deps = testDeps();
  const pancit = await addProduct(db, { name: 'Pancit', priceCentavos: 12_000, category: 'Meals' }, deps);
  const tea = await addProduct(db, { name: 'Iced tea', priceCentavos: 3500, category: 'Drinks' }, deps);
  const rice = await addProduct(db, { name: 'Extra rice', priceCentavos: 1500 }, deps);
  return { db, deps, pancit, tea, rice };
}

describe('products repository', () => {
  it('adds products in menu order with timestamps and a default category', async () => {
    const { db, pancit, tea, rice } = await menu();
    expect(pancit).toMatchObject({ id: 'id-1', sortOrder: 0, active: true, createdAt: '2026-04-10T02:00:00.000Z' });
    expect(tea.sortOrder).toBe(1);
    expect(rice).toMatchObject({ sortOrder: 2, category: 'Other' });
    expect((await listProducts(db)).map((p) => p.name)).toEqual(['Pancit', 'Iced tea', 'Extra rice']);
  });

  it('rejects invalid input and writes nothing', async () => {
    const db = freshDb();
    await expect(addProduct(db, { name: ' ', priceCentavos: 100 })).rejects.toThrow(ProductError);
    await expect(addProduct(db, { name: 'X', priceCentavos: 1.5 })).rejects.toThrow();
    expect(await listProducts(db, { includeHidden: true })).toEqual([]);
  });

  it('edits bump updatedAt; a no-op edit writes nothing', async () => {
    const { db, deps, pancit } = await menu();
    const edited = await updateProduct(db, pancit.id, { priceCentavos: 13_000 }, deps);
    expect(edited.priceCentavos).toBe(13_000);
    expect(edited.updatedAt > pancit.updatedAt).toBe(true);
    const same = await updateProduct(db, pancit.id, { priceCentavos: 13_000 }, deps);
    expect(same.updatedAt).toBe(edited.updatedAt);
    expect(await getProduct(db, pancit.id)).toEqual(edited);
  });

  it('hiding keeps the product (never deleted) but removes it from the order grid', async () => {
    const { db, deps, tea } = await menu();
    await setProductActive(db, tea.id, false, deps);
    expect((await listProducts(db)).map((p) => p.name)).toEqual(['Pancit', 'Extra rice']);
    expect(await listProducts(db, { includeHidden: true })).toHaveLength(3);
    await setProductActive(db, tea.id, true, deps);
    expect(await listProducts(db)).toHaveLength(3);
  });

  it('fails clearly for unknown products', async () => {
    await expect(updateProduct(freshDb(), 'nope', { name: 'X' })).rejects.toThrow(/not found/);
  });

  it('reorders and only rewrites moved products', async () => {
    const { db, deps, pancit, tea, rice } = await menu();
    const moved = await reorder(db, [rice.id, pancit.id, tea.id], deps);
    expect(moved).toBe(3);
    expect((await listProducts(db)).map((p) => p.name)).toEqual(['Extra rice', 'Pancit', 'Iced tea']);
    expect(await reorder(db, [rice.id, pancit.id, tea.id], deps)).toBe(0);
  });
});

describe('starter menus and CSV import (HANDOFF_v2 §3)', () => {
  it('addProducts saves a batch after the current menu, with option groups and template keys', async () => {
    const { db, deps } = await menu();
    const added = await addProducts(
      db,
      [
        { name: 'Milktea', priceCentavos: 8900, category: 'Milktea', optionGroups: makeMilktea().optionGroups, templateKey: 'milktea/milktea', needsPriceReview: true },
        { name: 'Fries', priceCentavos: 5900, category: 'Snacks', active: false },
      ],
      deps,
    );
    expect(added.map((p) => [p.name, p.sortOrder, p.needsPriceReview, p.active])).toEqual([
      ['Milktea', 3, true, true],
      ['Fries', 4, false, false],
    ]);
    expect((await getProduct(db, added[0]!.id))?.optionGroups).toHaveLength(3);
    expect(await addProducts(db, [], deps)).toEqual([]);
  });

  it('a bad product in a batch writes nothing', async () => {
    const { db, deps } = await menu();
    await expect(addProducts(db, [{ name: 'OK', priceCentavos: 1 }, { name: ' ', priceCentavos: 1 }], deps)).rejects.toThrow(ProductError);
    expect(await listProducts(db, { includeHidden: true })).toHaveLength(3);
  });

  it('"Price is correct" and editing the price both clear the Check price flag', async () => {
    const { db, deps } = await menu();
    const [a, b] = await addProducts(
      db,
      [
        { name: 'A', priceCentavos: 100, needsPriceReview: true },
        { name: 'B', priceCentavos: 100, needsPriceReview: true },
      ],
      deps,
    );
    expect((await confirmPrice(db, a!.id, deps)).needsPriceReview).toBe(false);
    expect((await updateProduct(db, b!.id, { priceCentavos: 150 }, deps)).needsPriceReview).toBe(false);
  });

  it('applyMenuCsv adds new rows and updates duplicates in one transaction', async () => {
    const { db, deps, pancit } = await menu();
    const r = parseMenuCsv('name,category,price\nPancit,Meals,125\nSisig,Meals,120\n');
    if (!r.ok) throw new Error(r.error);
    const existing = await listProducts(db, { includeHidden: true });
    expect(await applyMenuCsv(db, planMenuCsv(r.rows, existing, 'update'), deps)).toEqual({ added: 1, updated: 1 });
    expect((await getProduct(db, pancit.id))?.priceCentavos).toBe(12_500);
    expect((await listProducts(db)).map((p) => p.name)).toContain('Sisig');
    // Same file again with Skip: nothing changes.
    const again = planMenuCsv(r.rows, await listProducts(db, { includeHidden: true }), 'skip');
    expect(await applyMenuCsv(db, again, deps)).toEqual({ added: 0, updated: 0 });
  });
});

describe('first-run seed menu (DECISIONS D41)', () => {
  const seedInputs = () => {
    let n = 0;
    return productsFromTemplate(SEED_MENU!, {}, [], () => `g-${++n}`);
  };

  it('a fresh install gets the 5 seed products; a second launch adds nothing', async () => {
    const db = freshDb();
    const deps = testDeps();
    const added = await addProductsIfEmpty(db, seedInputs(), deps);
    expect(added.map((p) => p.priceCentavos)).toEqual([13_000, 10_000, 8000, 15_000, 12_000]);
    expect(added.every((p) => !p.needsPriceReview)).toBe(true);
    expect(await addProductsIfEmpty(db, seedInputs(), deps)).toEqual([]);
    expect(await listProducts(db, { includeHidden: true })).toHaveLength(5);
  });

  it('never overwrites an edited price or re-adds a hidden product', async () => {
    const db = freshDb();
    const deps = testDeps();
    const [pina] = await addProductsIfEmpty(db, seedInputs(), deps);
    await updateProduct(db, pina!.id, { priceCentavos: 14_000 }, deps);
    await setProductActive(db, pina!.id, false, deps);
    expect(await addProductsIfEmpty(db, seedInputs(), deps)).toEqual([]);
    expect(await getProduct(db, pina!.id)).toMatchObject({ priceCentavos: 14_000, active: false });
    expect(await listProducts(db, { includeHidden: true })).toHaveLength(5);
  });

  it('a phone that already has any product (even one the seller made) is left alone', async () => {
    const { db, deps } = await menu();
    expect(await addProductsIfEmpty(db, seedInputs(), deps)).toEqual([]);
    expect(await listProducts(db, { includeHidden: true })).toHaveLength(3);
  });
});
