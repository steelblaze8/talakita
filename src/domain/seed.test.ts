import { describe, expect, it } from 'vitest';
import spec from '../../specs/v4/seed-menu-v4.json';
import bundled from '../seed/seed-menu-v4.json';
import { menuSeed, parseSeedMenu, planSeed, SEED_TIME, seedProductId, SeedError } from './seed.ts';
import type { Product } from './types.ts';

const NOW = '2026-12-04T02:00:00.000Z';
const seed = parseSeedMenu(bundled);
const on = (products: readonly Product[], biz: string) => products.filter((p) => p.perBusiness[biz]?.available);

describe('seed menu (seed-menu-v4.json)', () => {
  it('[F2-03] the bundled seed is the spec file, unchanged', () => {
    expect(bundled).toEqual(spec);
  });

  it('[F1-01][F2-03] two businesses with label, full name, colour, order and categories; 37 + 5 products', () => {
    expect(seed.businesses).toEqual([
      { id: 'grumpys', label: "Grumpy's", fullName: "Grumpy's All Day Breakfast", color: '#B45309', sortOrder: 1,
        categories: ['Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others'] },
      { id: 'stall', label: 'Food Stall', fullName: "Grumpy's Food Stall", color: '#0F766E', sortOrder: 2, categories: ['Drinks', 'Food'] },
    ]);
    expect(seed.products.filter((p) => 'grumpys' in p.prices)).toHaveLength(37);
    expect(seed.products.filter((p) => 'stall' in p.prices)).toHaveLength(5);
  });

  it('[F2-02] prices become centavos and option presets resolve with stable ids (worked example 1)', () => {
    const find = (key: string) => seed.products.find((p) => p.key === key)!;
    const strawberry = find('grumpys/strawberry-milk-latte');
    expect(strawberry.prices).toEqual({ grumpys: 7900 });
    const size = strawberry.optionGroups[0]!;
    expect(size).toMatchObject({ id: 'grumpys/strawberry-milk-latte#size36', name: 'Size', required: true, multi: false });
    expect(size.options.map((o) => [o.id, o.name, o.priceDeltaCentavos, o.isDefault ?? false])).toEqual([
      ['grumpys/strawberry-milk-latte#size36/500ml', '500mL', 0, true],
      ['grumpys/strawberry-milk-latte#size36/700ml', '700mL', 3600, false],
    ]);
    expect(find('grumpys/spanish-latte').optionGroups[0]!.options[1]!.priceDeltaCentavos).toBe(1000);
    expect(find('seed/lemon').optionGroups[0]!.options.map((o) => [o.name, o.priceDeltaCentavos])).toEqual([['Plain', 0], ['Flavored', 2000]]);
    expect(find('grumpys/chicken-poppers').optionGroups[0]!.options.every((o) => !o.isDefault)).toBe(true);
  });

  it('[F2-03] a broken seed file explains itself', () => {
    expect(() => parseSeedMenu({ seedVersion: 4, businesses: [], products: [] })).toThrow(SeedError);
    expect(() => parseSeedMenu({ ...bundled, products: [{ key: 'x/y', name: 'Y', category: 'Nope', prices: { grumpys: '1.00' } }] })).toThrow(/category/);
    expect(() => parseSeedMenu({ ...bundled, products: [{ key: 'x/y', name: 'Y', category: 'Food', prices: { stall: 'abc' } }] })).toThrow(/price/);
    expect(() => parseSeedMenu({ ...bundled, products: [{ key: 'x/y', name: 'Y', category: 'Food', prices: { stall: '1.00' }, optionGroups: ['nope'] }] })).toThrow(/preset/);
    expect(() => parseSeedMenu('junk')).toThrow(SeedError);
  });
});

describe('planSeed', () => {
  it('[F2-03][F7-05] an empty phone gets both menus: 37 at Grumpy’s, 5 at the stall, prices confirmed, ids from the key', () => {
    const plan = planSeed(seed, { products: [], businesses: [] }, NOW);
    expect(plan.businesses.map((b) => b.id)).toEqual(['grumpys', 'stall']);
    expect(plan.businesses[0]).toMatchObject({ createdAt: SEED_TIME, updatedAt: SEED_TIME }); // [F6-05] the same on every phone
    expect(plan.add[0]).toMatchObject({ createdAt: SEED_TIME, updatedAt: SEED_TIME });
    expect(on(plan.add, 'grumpys')).toHaveLength(37);
    expect(on(plan.add, 'stall')).toHaveLength(5);
    expect(plan.add.every((p) => p.needsPriceReview === false && p.active)).toBe(true);
    const tapa = plan.add.find((p) => p.templateKey === 'grumpys/beef-tapa')!;
    expect(tapa).toMatchObject({
      id: seedProductId('grumpys/beef-tapa'),
      name: 'Beef Tapa',
      category: 'Breakfast',
      icon: '🥩',
      perBusiness: { grumpys: { available: true, priceCentavos: 10900 } },
      optionGroups: [],
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    });
    expect(new Set(plan.add.map((p) => p.id)).size).toBe(42);
    expect(plan.update).toEqual([]);
  });

  it('[F2-03] seeding is idempotent: a second run adds and changes nothing', () => {
    const first = planSeed(seed, { products: [], businesses: [] }, NOW);
    const again = planSeed(seed, { products: first.add, businesses: first.businesses }, '2026-12-05T00:00:00.000Z');
    expect(again).toEqual({ businesses: [], businessUpdates: [], add: [], update: [] });
  });

  it('[F2-03] existing stall products (seed/*) are matched by key, not duplicated; they gain their icon', () => {
    const oldLemon: Product = {
      ...menuSeed(seed, NOW).find((p) => p.templateKey === 'seed/lemon')!,
      id: 'old-uuid-lemon',
      icon: undefined as never,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    };
    delete (oldLemon as Partial<Product>).icon;
    const plan = planSeed(seed, { products: [oldLemon], businesses: [] }, NOW);
    expect(plan.add.find((p) => p.templateKey === 'seed/lemon')).toBeUndefined();
    expect(on(plan.add, 'stall')).toHaveLength(4);
    expect(plan.update).toEqual([{ ...oldLemon, icon: '🍋', needsPriceReview: false }]);
  });

  it('[F2-04] a product the user edited or hid is never overwritten', () => {
    const base = menuSeed(seed, NOW).find((p) => p.templateKey === 'seed/hibiscus')!;
    const edited = { ...base, id: 'e', name: 'Gumamela', priceCentavos: 9000, perBusiness: { stall: { available: true, priceCentavos: 9000 } }, icon: undefined as never, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z' };
    delete (edited as Partial<Product>).icon;
    const hidden = { ...menuSeed(seed, NOW).find((p) => p.templateKey === 'seed/pita-wrap')!, id: 'h', active: false, createdAt: NOW, updatedAt: NOW };
    const plan = planSeed(seed, { products: [edited, hidden], businesses: [] }, NOW);
    expect(plan.update).toEqual([]);
    expect(plan.add.map((p) => p.templateKey)).not.toContain('seed/hibiscus');
    expect(plan.add.map((p) => p.templateKey)).not.toContain('seed/pita-wrap');
  });

  it('[F2-05] existing businesses keep their order and settings; categories used by their products are added at the end', () => {
    const stall = { ...seed.businesses[1]!, label: 'My Stall', categories: ['Food', 'Drinks'], createdAt: NOW, updatedAt: NOW };
    const handmade = { ...menuSeed(seed, NOW)[0]!, id: 'm', templateKey: undefined as never, category: 'Snacks', perBusiness: { stall: { available: true, priceCentavos: 5000 } } };
    delete (handmade as Partial<Product>).templateKey;
    const plan = planSeed(seed, { products: [handmade], businesses: [stall] }, NOW);
    expect(plan.businesses.map((b) => b.id)).toEqual(['grumpys']);
    expect(plan.businessUpdates).toEqual([{ ...stall, categories: ['Food', 'Drinks', 'Snacks'], updatedAt: NOW }]);
  });
});
