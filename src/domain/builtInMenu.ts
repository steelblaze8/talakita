/** Turning products added by hand into built-in ones (specs/v4 F15). Used by scripts/menu-builtin.ts. */
import { centavosToPlain } from './money.ts';
import type { SeedMenu } from './seed.ts';
import type { Business, Product } from './types.ts';

/** A product as written in seed-menu-v4.json. */
export interface SeedFileProduct {
  key: string;
  /** The id it has on the owner's phones, so they don't get a second copy (F15-02). */
  id: string;
  name: string;
  category: string;
  icon?: string;
  prices: Record<string, string>;
  optionGroups?: {
    name: string;
    required: boolean;
    multi: boolean;
    options: { name: string; priceDelta: string; isDefault?: true }[];
  }[];
}

export interface BuiltInPlan {
  add: SeedFileProduct[];
  /** business id → its category list, new ones last. Only businesses that gain one. */
  categories: Record<string, string[]>;
  /** Left out, and why. */
  skipped: string[];
}

const slug = (s: string) =>
  s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** What to add to the built-in menu from a phone's products (F15-01). Built-in products are never changed. */
export function planBuiltIn(seed: SeedMenu, products: readonly Product[], businesses: readonly Pick<Business, 'id' | 'categories'>[] = []): BuiltInPlan {
  const keys = new Set(seed.products.map((p) => p.key));
  const ids = new Set(seed.products.flatMap((p) => (p.id ? [p.id] : [])));
  const cats = new Map(seed.businesses.map((b) => [b.id, [...b.categories]]));
  const plan: BuiltInPlan = { add: [], categories: {}, skipped: [] };
  for (const p of [...products].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))) {
    if ((p.templateKey && keys.has(p.templateKey)) || ids.has(p.id)) continue;
    const prices = Object.entries(p.perBusiness).filter(([b, o]) => o.available && cats.has(b));
    if (!p.active) plan.skipped.push(`${p.name}: hidden`);
    else if (prices.length === 0) plan.skipped.push(`${p.name}: not sold at any business`);
    else {
      let key = `added/${slug(p.name) || 'item'}`;
      for (let n = 2; keys.has(key); n++) key = `added/${slug(p.name) || 'item'}-${n}`;
      keys.add(key);
      const groups = p.optionGroups
        .map((g) => ({
          name: g.name,
          required: g.required,
          multi: g.multi,
          options: g.options
            .filter((o) => o.active)
            .map((o) => ({ name: o.name, priceDelta: centavosToPlain(o.priceDeltaCentavos), ...(o.isDefault ? { isDefault: true as const } : {}) })),
        }))
        .filter((g) => g.options.length > 0);
      plan.add.push({
        key,
        id: p.id,
        name: p.name,
        category: p.category,
        ...(p.icon ? { icon: p.icon } : {}),
        prices: Object.fromEntries(prices.map(([b, o]) => [b, centavosToPlain(o.priceCentavos)])),
        ...(groups.length ? { optionGroups: groups } : {}),
      });
      for (const [b] of prices) {
        const list = cats.get(b)!;
        if (!list.includes(p.category)) plan.categories[b] = (list.push(p.category), list);
      }
    }
  }
  // Keep the phone's own category order where it lists the new ones.
  for (const [b, list] of Object.entries(plan.categories)) {
    const order = businesses.find((x) => x.id === b)?.categories ?? [];
    const base = seed.businesses.find((x) => x.id === b)!.categories;
    const added = list.filter((c) => !base.includes(c));
    const rank = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length);
    plan.categories[b] = [...base, ...added.sort((x, y) => rank(x) - rank(y))];
  }
  return plan;
}
