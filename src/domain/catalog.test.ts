/** Per-business catalog rules (specs/v4 F2), with the owner's real menus as data. */
import { describe, expect, it } from 'vitest';
import bundled from '../seed/seed-menu-v4.json';
import {
  CatalogError,
  displayName,
  isOnMenu,
  menuCategories,
  menuFor,
  menuName,
  basePrice,
  businessesNeedingCategory,
  pricedMenu,
  priceRangeAt,
  priceSummary,
  searchMenu,
  setOffer,
  tilePrice,
  unitPrice,
  withPrice,
} from './catalog.ts';
import { defaultSelection, selectionSnapshot, type OptionSelection } from './options.ts';
import { menuSeed, parseSeedMenu } from './seed.ts';
import { makeProduct } from './testing/fixtures.ts';
import type { Product } from './types.ts';

const NOW = '2026-12-04T02:00:00.000Z';
const LATER = '2026-12-04T03:00:00.000Z';
const seed = parseSeedMenu(bundled);
const products = menuSeed(seed, NOW);
const categoriesOf = (id: string) => seed.businesses.find((b) => b.id === id)!.categories;
const grumpys = menuFor(products, 'grumpys', categoriesOf('grumpys'));
const stall = menuFor(products, 'stall', categoriesOf('stall'));
const byKey = (key: string) => products.find((p) => p.templateKey === key)!;
/** Picks options by name, e.g. { Size: '700mL' }. */
const choose = (p: Product, picks: Record<string, string>): OptionSelection => {
  const sel: Record<string, readonly string[]> = { ...defaultSelection(p) };
  for (const g of p.optionGroups) {
    const name = picks[g.name];
    if (name) sel[g.id] = [g.options.find((o) => o.name === name)!.id];
  }
  return sel;
};

describe('menu per business', () => {
  it('[F2-01] a business shows only products available there, never hidden ones', () => {
    expect(grumpys).toHaveLength(37);
    expect(stall).toHaveLength(5);
    expect(grumpys.some((p) => p.name === 'Piña Colada')).toBe(false);
    expect(stall.some((p) => p.name === 'Beef Tapa')).toBe(false);
    const both = makeProduct({ perBusiness: { grumpys: { available: true, priceCentavos: 4500 }, stall: { available: false, priceCentavos: 5000 } } });
    expect(isOnMenu(both, 'grumpys')).toBe(true);
    expect(isOnMenu(both, 'stall')).toBe(false);
    expect(isOnMenu(both, 'nowhere')).toBe(false);
    expect(isOnMenu({ ...both, active: false }, 'grumpys')).toBe(false);
  });

  it('[F2-05] products follow the business’s category order, then their own order', () => {
    expect([...new Set(grumpys.map((p) => p.category))]).toEqual(['Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others']);
    expect(grumpys.slice(0, 3).map((p) => p.name)).toEqual(['Beef Tapa', 'Chicken Tocino', 'Pork Tocino']);
    expect(stall.map((p) => p.category)).toEqual(['Drinks', 'Drinks', 'Drinks', 'Food', 'Food']);
    // A category not in the business's list (e.g. typed for a new product) comes last.
    const odd = makeProduct({ name: 'Turon', category: 'Snacks', sortOrder: -1, perBusiness: { stall: { available: true, priceCentavos: 2500 } } });
    expect(menuFor([...products, odd], 'stall', categoriesOf('stall')).at(-1)!.name).toBe('Turon');
  });

  it('[F2-05] categories the business doesn’t list keep the order they first appear in, after the listed ones', () => {
    const meals = makeProduct({ name: 'Pancit', category: 'Meals', sortOrder: 0, perBusiness: { grumpys: { available: true, priceCentavos: 1 } } });
    const drinks = makeProduct({ name: 'Iced tea', category: 'Drinks', sortOrder: 1, perBusiness: { grumpys: { available: true, priceCentavos: 1 } } });
    const tapa = byKey('grumpys/beef-tapa');
    const menu = menuFor([drinks, meals, tapa], 'grumpys', categoriesOf('grumpys'));
    expect(menu.map((p) => p.category)).toEqual(['Breakfast', 'Meals', 'Drinks']);
    expect(menuCategories(menu, categoriesOf('grumpys'))).toEqual(['Breakfast', 'Meals', 'Drinks']);
  });

  it('[F2-05] the category tabs are the business’s categories that have at least one product, in order', () => {
    expect(menuCategories(grumpys, categoriesOf('grumpys'))).toEqual(['Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others']);
    const noCoffeePro = grumpys.filter((p) => p.category !== 'Coffee Pro');
    expect(menuCategories(noCoffeePro, categoriesOf('grumpys'))).not.toContain('Coffee Pro');
    const withSnacks = [...stall, makeProduct({ category: 'Snacks' })];
    expect(menuCategories(withSnacks, categoriesOf('stall'))).toEqual(['Drinks', 'Food', 'Snacks']);
  });
});

describe('prices per business', () => {
  it('[F2-02] base price at the business plus the chosen options (worked example 1)', () => {
    const strawberry = byKey('grumpys/strawberry-milk-latte');
    expect(unitPrice(strawberry, 'grumpys', choose(strawberry, { Size: '700mL' }))).toBe(11_500);
    expect(unitPrice(strawberry, 'grumpys', choose(strawberry, { Size: '500mL' }))).toBe(7900);
    const spanish = byKey('grumpys/spanish-latte');
    expect(unitPrice(spanish, 'grumpys', choose(spanish, { Size: '700mL' }))).toBe(7900);
    const lemon = byKey('seed/lemon');
    expect(unitPrice(lemon, 'stall', choose(lemon, { Flavor: 'Flavored' }))).toBe(10_000);
  });

  it('[F2-02] option deltas are shared, base prices are not: the same product costs differently per business', () => {
    const tea = makeProduct({
      optionGroups: byKey('grumpys/okinawa').optionGroups,
      perBusiness: { grumpys: { available: true, priceCentavos: 4500 }, stall: { available: true, priceCentavos: 5000 } },
    });
    const big = choose(tea, { Size: '700mL' });
    expect(unitPrice(tea, 'grumpys', big)).toBe(5500);
    expect(unitPrice(tea, 'stall', big)).toBe(6000);
    expect(priceRangeAt(tea, 'grumpys')).toEqual({ min: 4500, max: 5500 });
    expect(priceRangeAt(tea, 'stall')).toEqual({ min: 5000, max: 6000 });
  });

  it('[F2-02] a product not sold at a business has no price there', () => {
    expect(() => unitPrice(byKey('grumpys/beef-tapa'), 'stall', {})).toThrow(CatalogError);
    expect(() => priceRangeAt(byKey('grumpys/beef-tapa'), 'stall')).toThrow(/not sold at stall/);
  });
});

describe('names on the menu', () => {
  it('[F2-07] same-name products in different categories get their category (worked example 2)', () => {
    const milkTea = byKey('grumpys/dark-choco-milktea');
    const coffee = byKey('grumpys/dark-choco-coffee');
    expect(menuName(milkTea, grumpys)).toBe('Dark Choco (Milk Tea)');
    expect(menuName(coffee, grumpys)).toBe('Dark Choco (Classic Coffee)');
    const snap = selectionSnapshot(milkTea, choose(milkTea, { Size: '500mL' }));
    expect(displayName(milkTea, snap, grumpys)).toBe('Dark Choco (Milk Tea) – 500mL');
    expect(displayName(coffee, selectionSnapshot(coffee, choose(coffee, { Size: '700mL' })), grumpys)).toBe('Dark Choco (Classic Coffee) – 700mL');
  });

  it('[F2-07] unique names stay as they are; matching ignores case and spaces; Food Stall has no duplicates', () => {
    expect(menuName(byKey('grumpys/okinawa'), grumpys)).toBe('Okinawa');
    expect(stall.map((p) => menuName(p, stall))).toEqual(stall.map((p) => p.name));
    const lemon = byKey('seed/lemon');
    expect(displayName(lemon, selectionSnapshot(lemon, choose(lemon, { Flavor: 'Plain' })), stall)).toBe('Lemon – Plain');
    const a = makeProduct({ name: 'Iced Tea', category: 'Others' });
    const b = makeProduct({ name: ' iced tea ', category: 'Drinks' });
    expect(menuName(a, [a, b])).toBe('Iced Tea (Others)');
    // Two with the same name in the same category can't be told apart by category: name only.
    const c = makeProduct({ name: 'Iced Tea', category: 'Others' });
    expect(menuName(a, [a, c])).toBe('Iced Tea');
  });
});

describe('availability per business', () => {
  it('[F2-11] hiding a product at one business leaves the other untouched', () => {
    const both = makeProduct({ perBusiness: { grumpys: { available: true, priceCentavos: 4500 }, stall: { available: true, priceCentavos: 5000 } }, updatedAt: NOW, createdAt: NOW });
    const hidden = setOffer(both, 'grumpys', { available: false }, LATER);
    expect(hidden.perBusiness).toEqual({ grumpys: { available: false, priceCentavos: 4500 }, stall: { available: true, priceCentavos: 5000 } });
    expect(isOnMenu(hidden, 'grumpys')).toBe(false);
    expect(isOnMenu(hidden, 'stall')).toBe(true);
    expect(hidden.updatedAt).toBe(LATER);
  });

  it('[F2-11] selling at a new business needs a price there; no change returns the same product', () => {
    const tapa = byKey('grumpys/beef-tapa');
    expect(() => setOffer(tapa, 'stall', { available: true }, LATER)).toThrow(/price/);
    const both = setOffer(tapa, 'stall', { available: true, priceCentavos: 12_000 }, LATER);
    expect(both.perBusiness.stall).toEqual({ available: true, priceCentavos: 12_000 });
    expect(both.perBusiness.grumpys).toEqual(tapa.perBusiness.grumpys);
    expect(setOffer(tapa, 'grumpys', { available: true }, LATER)).toBe(tapa);
    expect(() => setOffer(tapa, 'grumpys', { priceCentavos: -1 }, LATER)).toThrow(CatalogError);
  });
});

describe('order screen helpers (v4 T4)', () => {
  it('[F2-10] search finds names ignoring case and accents: "pina" finds Piña Colada', () => {
    expect(searchMenu(stall, 'pina').map((p) => p.name)).toEqual(['Piña Colada']);
    expect(searchMenu(stall, '  PIÑA ').map((p) => p.name)).toEqual(['Piña Colada']);
    expect(searchMenu(grumpys, 'dark').map((p) => p.templateKey)).toEqual(['grumpys/dark-choco-coffee', 'grumpys/dark-choco-milktea', 'grumpys/dark-choco-shaker']);
    expect(searchMenu(grumpys, 'pina')).toEqual([]); // only the current business's menu is searched
    expect(searchMenu(stall, '')).toEqual(stall);
    expect(searchMenu(stall, '   ')).toEqual(stall);
  });

  it('[F2-06] a tile shows "from" the starting price for a product with options, the price otherwise', () => {
    const menu = pricedMenu(products, 'grumpys', categoriesOf('grumpys'));
    const tile = (key: string) => tilePrice(menu.find((p) => p.templateKey === key)!);
    expect(tile('grumpys/beef-tapa')).toBe('₱109.00');
    expect(tile('grumpys/spanish-latte')).toBe('from ₱69.00');
    expect(tile('grumpys/strawberry-milk-latte')).toBe('from ₱79.00');
    expect(tile('grumpys/chicken-poppers')).toBe('from ₱79.00'); // flavors cost the same: still a choice to make
    expect(tile('grumpys/lemonade')).toBe('₱70.00');
  });
});

describe('prices on the products list (v4 T5)', () => {
  const labels = [{ id: 'grumpys', label: "Grumpy's" }, { id: 'stall', label: 'Food Stall' }];
  it('[F2-08] one business: its price or range; two: each with its label; base price and repricing per business', () => {
    const both = makeProduct({ perBusiness: { stall: { available: true, priceCentavos: 5000 }, grumpys: { available: true, priceCentavos: 4500 } } });
    expect(priceSummary(both, labels)).toBe("Grumpy's ₱45.00 · Food Stall ₱50.00");
    expect(priceSummary(byKey('grumpys/spanish-latte'), labels)).toBe('₱69.00 – ₱79.00');
    expect(priceSummary({ ...both, perBusiness: { stall: { available: false, priceCentavos: 1 } } }, labels)).toBe('Not sold anywhere');
    expect(basePrice(both)).toBe(5000);
    expect(basePrice(both, 'grumpys')).toBe(4500);
    expect(basePrice({ perBusiness: {} })).toBe(0);
    expect(withPrice(both.perBusiness, 6000, 'grumpys')).toEqual({ stall: { available: true, priceCentavos: 5000 }, grumpys: { available: true, priceCentavos: 6000 } });
    const half = { stall: { available: true, priceCentavos: 5000 }, grumpys: { available: false, priceCentavos: 4500 } };
    expect(withPrice(half, 5500)).toEqual({ stall: { available: true, priceCentavos: 5500 }, grumpys: { available: false, priceCentavos: 4500 } });
  });
});

describe('categories follow products (v4 T5)', () => {
  it('[F2-08] a business gains a category its products use, in order, once', () => {
    const businesses = [{ id: 'grumpys', categories: ['Breakfast'] }, { id: 'stall', categories: ['Drinks'] }];
    const p = (category: string, biz: string) => ({ category, perBusiness: { [biz]: { available: true, priceCentavos: 1 } } });
    expect(businessesNeedingCategory(businesses, [p('Snacks', 'stall'), p('Snacks', 'stall'), p('Sweets', 'stall')])).toEqual([{ id: 'stall', categories: ['Drinks', 'Snacks', 'Sweets'] }]);
    expect(businessesNeedingCategory(businesses, [p('Breakfast', 'grumpys')])).toEqual([]);
  });
});

describe('prices to check', () => {
  it('[F7-05] counts visible products whose price still needs checking', async () => {
    const { countPricesToCheck } = await import('./catalog.ts');
    const { makeProduct: mp } = await import('./testing/fixtures.ts');
    expect(countPricesToCheck([mp({ needsPriceReview: true }), mp({ needsPriceReview: true, active: false }), mp()])).toBe(1);
  });
});
