import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORY,
  ProductError,
  createProduct,
  editProduct,
  listCategories,
  nextSortOrder,
  reorderProducts,
  sortProducts,
} from './product.ts';
import { cleanSettings, defaultSettings, SettingsError } from './settings.ts';
import { makeProduct } from './testing/fixtures.ts';

const now = '2026-04-10T02:00:00.000Z';
const later = '2026-04-10T03:00:00.000Z';
const ctx = { now, newId: () => 'p-new', sortOrder: 4 };

describe('createProduct', () => {
  it('normalises whitespace and defaults the category', () => {
    expect(createProduct({ name: '  Pancit   Canton ', priceCentavos: 12_000 }, ctx)).toEqual({
      id: 'p-new',
      name: 'Pancit Canton',
      priceCentavos: 12_000,
      category: DEFAULT_CATEGORY,
      sortOrder: 4,
      active: true,
      optionGroups: [],
      needsPriceReview: false,
      createdAt: now,
      updatedAt: now,
    });
    expect(createProduct({ name: 'Tea', priceCentavos: 0, category: ' Drinks ' }, ctx).category).toBe('Drinks');
  });

  it.each([
    ['blank name', { name: '  ', priceCentavos: 100 }],
    ['long name', { name: 'x'.repeat(61), priceCentavos: 100 }],
    ['long category', { name: 'X', priceCentavos: 100, category: 'c'.repeat(31) }],
    ['negative price', { name: 'X', priceCentavos: -1 }],
  ])('rejects %s', (_l, input) => {
    expect(() => createProduct(input, ctx)).toThrow(ProductError);
  });

  it('rejects fractional centavos', () => {
    expect(() => createProduct({ name: 'X', priceCentavos: 1.5 }, ctx)).toThrow();
  });
});

describe('editProduct', () => {
  it('applies a patch and bumps updatedAt', () => {
    const p = makeProduct();
    const e = editProduct(p, { name: 'Lomi', priceCentavos: 9000, category: 'Noodles', active: false, sortOrder: 3 }, later);
    expect(e).toMatchObject({ name: 'Lomi', priceCentavos: 9000, category: 'Noodles', active: false, sortOrder: 3, updatedAt: later });
    expect(e.createdAt).toBe(p.createdAt);
  });

  it('returns the same object when nothing really changed', () => {
    const p = makeProduct({ name: 'Pancit' });
    expect(editProduct(p, { name: ' Pancit ' }, later)).toBe(p);
    expect(editProduct(p, {}, later)).toBe(p);
  });

  it('validates edited fields', () => {
    expect(() => editProduct(makeProduct(), { name: '' }, later)).toThrow(ProductError);
  });
});

describe('ordering and categories', () => {
  const a = makeProduct({ id: 'a', name: 'A', sortOrder: 0, category: 'Meals' });
  const b = makeProduct({ id: 'b', name: 'B', sortOrder: 1, category: 'Drinks' });
  const c = makeProduct({ id: 'c', name: 'C', sortOrder: 2, category: 'Meals' });

  it('nextSortOrder', () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([a, c])).toBe(3);
  });

  it('sorts by sortOrder then name', () => {
    const tie = makeProduct({ id: 't', name: 'AA', sortOrder: 0 });
    expect(sortProducts([c, tie, b, a]).map((p) => p.id)).toEqual(['a', 't', 'b', 'c']);
  });

  it('reorder returns only moved products, unlisted ones go last', () => {
    const changed = reorderProducts([a, b, c], ['c', 'a', 'ghost'], later);
    expect(changed.map((p) => [p.id, p.sortOrder])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
    expect(changed.every((p) => p.updatedAt === later)).toBe(true);
    expect(reorderProducts([a, b, c], ['a', 'b', 'c'], later)).toEqual([]);
  });

  it('lists categories in menu order without duplicates', () => {
    expect(listCategories([c, b, a])).toEqual(['Meals', 'Drinks']);
  });
});

describe('settings rules', () => {
  it('defaults: tax unset, gross base, not onboarded', () => {
    expect(defaultSettings('d1')).toEqual({
      businessName: '',
      staffName: '',
      deviceId: 'd1',
      taxRegime: 'unset',
      taxBase: 'gross',
      menuOwner: true,
      onboardingDone: false,
    });
  });

  it('cleans names and validates', () => {
    const s = { ...defaultSettings('d1'), businessName: ' Nena  Eatery ', staffName: "Ana's phone" };
    expect(cleanSettings(s)).toMatchObject({ businessName: 'Nena Eatery' });
    expect(() => cleanSettings({ ...s, staffName: '' })).toThrow(SettingsError);
    expect(() => cleanSettings({ ...s, businessName: 'x'.repeat(61) })).toThrow(/longer/);
    expect(() => cleanSettings({ ...s, deviceId: '' })).toThrow(/device id/);
  });
});
