import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORY,
  ProductError,
  createProduct,
  editProduct,
  listCategories,
  nextSortOrder,
  reorderProducts,
  sortProducts, mirrorPrice } from './product.ts';
import { cleanSettings, defaultSettings, SettingsError } from './settings.ts';
import { OptionError } from './options.ts';
import { makeMilktea, makeProduct } from './testing/fixtures.ts';

const now = '2026-04-10T02:00:00.000Z';
const later = '2026-04-10T03:00:00.000Z';
const ctx = { now, newId: () => 'p-new', sortOrder: 4 };

describe('[F2-01] per-business prices (v4 T1; the single price is a temporary mirror)', () => {
  it('[F2-01] a new product is sold at the given business (default Grumpy’s), with an icon if given', () => {
    expect(createProduct({ name: 'Iced Tea', priceCentavos: 4500, businessId: 'stall', icon: ' 🧊 ' }, ctx)).toMatchObject({
      perBusiness: { stall: { available: true, priceCentavos: 4500 } },
      priceCentavos: 4500,
      icon: '🧊',
    });
    expect(createProduct({ name: 'X', priceCentavos: 1 }, ctx).perBusiness).toEqual({ grumpys: { available: true, priceCentavos: 1 } });
  });

  it('[F2-01] the mirror is the price where it is sold; a single-price edit changes only businesses that sell it', () => {
    expect(mirrorPrice({ grumpys: { available: false, priceCentavos: 100 }, stall: { available: true, priceCentavos: 200 } })).toBe(200);
    expect(mirrorPrice({ grumpys: { available: false, priceCentavos: 100 } })).toBe(100);
    expect(mirrorPrice({})).toBe(0);
    const p = makeProduct({ perBusiness: { grumpys: { available: false, priceCentavos: 100 }, stall: { available: true, priceCentavos: 200 } } });
    expect(editProduct(p, { priceCentavos: 250 }, later).perBusiness).toEqual({
      grumpys: { available: false, priceCentavos: 100 },
      stall: { available: true, priceCentavos: 250 },
    });
    const nowhere = makeProduct({ perBusiness: { stall: { available: false, priceCentavos: 200 } } });
    expect(editProduct(nowhere, { priceCentavos: 300 }, later).perBusiness).toEqual({ stall: { available: false, priceCentavos: 300 } });
  });
});

describe('createProduct', () => {
  it('normalises whitespace and defaults the category', () => {
    expect(createProduct({ name: '  Pancit   Canton ', priceCentavos: 12_000 }, ctx)).toEqual({
      id: 'p-new',
      name: 'Pancit Canton',
      priceCentavos: 12_000,
      perBusiness: { grumpys: { available: true, priceCentavos: 12_000 } },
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

  it('accepts option groups, a template key and the price-review flag', () => {
    const p = createProduct(
      {
        name: 'Milktea',
        priceCentavos: 8900,
        optionGroups: makeMilktea().optionGroups,
        templateKey: 'milktea/milktea',
        needsPriceReview: true,
      },
      ctx,
    );
    expect(p).toMatchObject({ templateKey: 'milktea/milktea', needsPriceReview: true });
    expect(p.optionGroups).toHaveLength(3);
    expect(createProduct({ name: 'X', priceCentavos: 1, templateKey: '' }, ctx)).not.toHaveProperty('templateKey');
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
    const m = editProduct(makeProduct(), { optionGroups: makeMilktea().optionGroups }, later);
    expect(editProduct(m, { optionGroups: structuredClone(m.optionGroups) }, '2026-12-01T00:00:00.000Z')).toBe(m);
  });

  it('editing the price confirms it (clears the Check price flag); same price does not', () => {
    const p = makeProduct({ priceCentavos: 8900, needsPriceReview: true });
    expect(editProduct(p, { priceCentavos: 9500 }, later)).toMatchObject({ priceCentavos: 9500, needsPriceReview: false });
    expect(editProduct(p, { priceCentavos: 8900 }, later)).toBe(p);
    expect(editProduct(p, { needsPriceReview: false }, later)).toMatchObject({ needsPriceReview: false, updatedAt: later });
    expect(editProduct(p, { name: 'Other' }, later).needsPriceReview).toBe(true);
  });

  it('replaces option groups after validating them', () => {
    const p = makeProduct();
    const groups = makeMilktea().optionGroups;
    const e = editProduct(p, { optionGroups: groups }, later);
    expect(e.optionGroups.map((g) => [g.name, g.sortOrder])).toEqual([
      ['Size', 0],
      ['Flavor', 1],
      ['Add-ons', 2],
    ]);
    expect(e.updatedAt).toBe(later);
    expect(() => editProduct(p, { optionGroups: [{ ...groups[0]!, name: ' ' }] }, later)).toThrow(OptionError);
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
