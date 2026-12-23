/**
 * The owner's two menus (specs/v4, F1-01, F2-03, F2-04, F7-05): parsing
 * `seed-menu-v4.json` and planning what to add so seeding is idempotent and
 * never overwrites what the seller changed. Pure; the data layer applies the plan.
 */
import { parsePesos } from './money.ts';
import type { Business, OptionGroup, Product } from './types.ts';

export class SeedError extends Error {
  override name = 'SeedError';
}

export interface SeedBusiness {
  id: string;
  label: string;
  fullName: string;
  color: string;
  sortOrder: number;
  categories: string[];
}

export interface SeedProduct {
  key: string;
  /** For a product the owner added by hand first: the id it has on their phones (specs/v4 F15-02). */
  id?: string;
  name: string;
  category: string;
  icon?: string;
  /** business id → base price in centavos */
  prices: Record<string, number>;
  /** Resolved from the presets, with ids derived from the key (same on every phone). */
  optionGroups: OptionGroup[];
}

export interface SeedMenu {
  seedVersion: number;
  businesses: SeedBusiness[];
  products: SeedProduct[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new SeedError(`${what} is missing`);
  return v.trim();
};
const price = (v: unknown, what: string): number => {
  const c = typeof v === 'string' ? parsePesos(v) : null;
  if (c === null) throw new SeedError(`${what}: price "${String(v)}" is not a peso amount`);
  return c;
};
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** "grumpys/beef-tapa" → "seed-grumpys-beef-tapa": the same id on every phone, so two phones seeding offline don't duplicate. */
export function seedProductId(key: string): string {
  return `seed-${slug(key)}`;
}

function preset(raw: unknown, presetName: string, key: string): OptionGroup {
  if (!isObj(raw)) throw new SeedError(`${key}: unknown option preset "${presetName}"`);
  const groupId = `${key}#${presetName}`;
  const options = Array.isArray(raw.options) ? raw.options : [];
  if (options.length === 0) throw new SeedError(`preset ${presetName} has no options`);
  return {
    id: groupId,
    name: str(raw.name, `preset ${presetName} name`),
    required: raw.required === true,
    multi: raw.multi === true,
    sortOrder: 0,
    options: options.map((o) => {
      if (!isObj(o)) throw new SeedError(`preset ${presetName}: bad option`);
      const name = str(o.name, `preset ${presetName} option name`);
      return {
        id: `${groupId}/${slug(name)}`,
        name,
        priceDeltaCentavos: price(o.priceDelta, `preset ${presetName} option ${name}`),
        ...(o.isDefault === true ? { isDefault: true } : {}),
        active: true,
      };
    }),
  };
}

/** Validates the seed file and converts pesos to centavos. Throws SeedError naming the problem. */
export function parseSeedMenu(raw: unknown): SeedMenu {
  if (!isObj(raw)) throw new SeedError('the seed file is not a JSON object');
  const categories = isObj(raw.categories) ? raw.categories : {};
  const businesses = (Array.isArray(raw.businesses) ? raw.businesses : []).map((b): SeedBusiness => {
    if (!isObj(b)) throw new SeedError('a business entry is not an object');
    const id = str(b.id, 'business id');
    const cats = categories[id];
    return {
      id,
      label: str(b.label, `${id} label`),
      fullName: str(b.fullName, `${id} full name`),
      color: str(b.color, `${id} colour`),
      sortOrder: typeof b.sortOrder === 'number' ? b.sortOrder : 0,
      categories: Array.isArray(cats) ? cats.map((c) => str(c, `${id} category`)) : [],
    };
  });
  if (businesses.length === 0) throw new SeedError('the seed file has no businesses');
  const presets = isObj(raw.optionGroupPresets) ? raw.optionGroupPresets : {};
  const products = (Array.isArray(raw.products) ? raw.products : []).map((p): SeedProduct => {
    if (!isObj(p)) throw new SeedError('a product entry is not an object');
    const key = str(p.key, 'product key');
    const name = str(p.name, `${key} name`);
    const category = str(p.category, `${key} category`);
    const prices: Record<string, number> = {};
    for (const [biz, v] of Object.entries(isObj(p.prices) ? p.prices : {})) {
      const b = businesses.find((x) => x.id === biz);
      if (!b) throw new SeedError(`${key}: unknown business "${biz}"`);
      if (!b.categories.includes(category)) throw new SeedError(`${key}: category "${category}" is not on ${biz}'s menu`);
      prices[biz] = price(v, key);
    }
    if (Object.keys(prices).length === 0) throw new SeedError(`${key}: no business sells it`);
    // A preset's name, or the group itself (products added by hand, F15).
    const groups = (Array.isArray(p.optionGroups) ? p.optionGroups : []).map((g, i) => ({
      ...(isObj(g) ? preset(g, slug(str(g.name, `${key} option group`)), key) : preset(presets[String(g)], String(g), key)),
      sortOrder: i,
    }));
    return {
      key,
      ...(typeof p.id === 'string' && p.id ? { id: p.id } : {}),
      name,
      category,
      ...(typeof p.icon === 'string' && p.icon ? { icon: p.icon } : {}),
      prices,
      optionGroups: groups,
    };
  });
  return { seedVersion: typeof raw.seedVersion === 'number' ? raw.seedVersion : 0, businesses, products };
}

/** Every seed product as a new product (seed order = sortOrder; prices confirmed, F7-05). */
export function menuSeed(seed: SeedMenu, now: string): Product[] {
  return seed.products.map((p, i) => {
    const perBusiness = Object.fromEntries(Object.entries(p.prices).map(([b, c]) => [b, { available: true, priceCentavos: c }]));
    return {
      id: p.id ?? seedProductId(p.key),
      templateKey: p.key,
      name: p.name,
      category: p.category,
      ...(p.icon ? { icon: p.icon } : {}),
      perBusiness,
      optionGroups: p.optionGroups,
      active: true,
      needsPriceReview: false,
      sortOrder: i,
      createdAt: now,
      updatedAt: now,
    };
  });
}

/** Changed by the seller since it was saved, or hidden: seeding leaves it alone (F2-04). */
export function isSellerEdited(p: Product): boolean {
  return !p.active || p.updatedAt > p.createdAt || Object.values(p.perBusiness ?? {}).some((o) => !o.available);
}

export interface SeedPlan {
  /** Businesses this phone doesn't have yet. */
  businesses: Business[];
  /** Existing businesses that need categories their products use. */
  businessUpdates: Business[];
  /** Seed products this phone doesn't have (matched by templateKey). */
  add: Product[];
  /** Matched, unedited products that gain what the seed adds (icon, confirmed price, a business). */
  update: Product[];
}

/**
 * What seeding would change on a phone with these products and businesses.
 * Idempotent: planning again after applying the plan returns an empty plan.
 */
/**
 * When seeded rows were "made" (specs/v4 F6-05): a fixed time older than any
 * real edit, the same on every phone. A phone that seeds later must not look newer than the
 * owner's earlier edits of the same rows, or "newer wins" would undo them.
 */
export const SEED_TIME = '2000-01-01T00:00:00.000Z';

export function planSeed(seed: SeedMenu, have: { products: readonly Product[]; businesses: readonly Business[] }, now: string): SeedPlan {
  const byKey = new Map(have.products.filter((p) => p.templateKey).map((p) => [p.templateKey!, p]));
  const byId = new Map(have.products.map((p) => [p.id, p]));
  const fresh = menuSeed(seed, SEED_TIME);
  const add: Product[] = [];
  const update: Product[] = [];
  for (const s of fresh) {
    const mine = byKey.get(s.templateKey!) ?? byId.get(s.id);
    if (!mine) {
      add.push(s);
      continue;
    }
    if (isSellerEdited(mine)) continue;
    const perBusiness = { ...mine.perBusiness };
    for (const [b, offer] of Object.entries(s.perBusiness)) perBusiness[b] ??= offer;
    const next: Product = {
      ...mine,
      ...(mine.icon || !s.icon ? {} : { icon: s.icon }),
      perBusiness,
      needsPriceReview: false,
    };
    if (JSON.stringify(next) !== JSON.stringify(mine)) update.push(next);
  }

  // Categories: the seed's order first, then any category a product sold there uses.
  const all = [...have.products.map((p) => update.find((u) => u.id === p.id) ?? p), ...add];
  const needed = (bizId: string, base: readonly string[]) => {
    const extra = all
      .filter((p) => p.perBusiness?.[bizId]?.available && !base.includes(p.category))
      .map((p) => p.category);
    return [...base, ...new Set(extra)];
  };
  const existing = new Map(have.businesses.map((b) => [b.id, b]));
  const businesses = seed.businesses
    .filter((b) => !existing.has(b.id))
    .map((b): Business => ({ ...b, categories: needed(b.id, b.categories), createdAt: SEED_TIME, updatedAt: SEED_TIME }));
  const businessUpdates = have.businesses.flatMap((b) => {
    const categories = needed(b.id, b.categories);
    return categories.length === b.categories.length ? [] : [{ ...b, categories, updatedAt: now }];
  });
  return { businesses, businessUpdates, add, update };
}
