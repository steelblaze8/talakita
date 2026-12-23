import { describe, expect, it } from 'vitest';
import seedFile from '../seed/seed-menu-v4.json';
import { planBuiltIn } from './builtInMenu.ts';
import { menuSeed, parseSeedMenu, planSeed } from './seed.ts';
import { makeMilktea, makeProduct } from './testing/fixtures.ts';

const seed = parseSeedMenu(seedFile);
const at = '2026-12-01T00:00:00.000Z';
const turon = makeProduct({ id: 'uuid-turon', name: 'Turon', category: 'Snacks', icon: '🍌', perBusiness: { stall: { available: true, priceCentavos: 2550 }, grumpys: { available: false, priceCentavos: 1 } } });
const tea = makeMilktea({ id: 'uuid-tea', category: 'Drinks' });
/** The seed file with the plan written into it, as the script does. */
const built = (plan: ReturnType<typeof planBuiltIn>) =>
  parseSeedMenu({ ...seedFile, categories: { ...seedFile.categories, ...plan.categories }, products: [...seedFile.products, ...plan.add] });

describe('products added by hand become built-in', () => {
  it('[F15-01] adds what the built-in menu lacks, with prices, icon, category and options; hidden ones are left out', () => {
    const plan = planBuiltIn(seed, [...menuSeed(seed, at), turon, tea, makeProduct({ name: 'Old', active: false })]);
    expect(plan.skipped).toEqual(['Old: hidden']);
    expect(plan.categories).toEqual({ stall: ['Drinks', 'Food', 'Snacks'] });
    expect(plan.add.map((p) => p.name).sort()).toEqual(['Milktea', 'Turon']);
    const next = built(plan);
    expect(next.products.find((p) => p.name === 'Turon')).toMatchObject({ id: 'uuid-turon', key: 'added/turon', icon: '🍌', prices: { stall: 2550 } });
    const groups = next.products.find((p) => p.name === 'Milktea')!.optionGroups;
    expect(groups.map((g) => [g.name, g.multi, g.options.length])).toEqual(expect.arrayContaining([['Size', false, 2], ['Add-ons', true, 2]]));
    expect(planBuiltIn(next, [turon, tea]).add).toEqual([]); // running it again adds nothing
  });

  it('[F15-02] a phone that already has the product keeps its own copy; a new phone gets it', () => {
    const next = built(planBuiltIn(seed, [turon]));
    const have = [...menuSeed(seed, at), { ...turon, name: 'Turon special', updatedAt: at }];
    expect(planSeed(next, { products: have, businesses: [] }, at)).toMatchObject({ add: [], update: [] });
    expect(planSeed(next, { products: [], businesses: [] }, at).add.find((p) => p.id === 'uuid-turon')).toMatchObject({ name: 'Turon', active: true });
  });
});
