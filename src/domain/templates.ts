/**
 * Starter menus (HANDOFF_v2 §3.1–3.2): bundled JSON templates per store type.
 *
 * Templates are data written by hand, so they're validated like an imported
 * file (hand-written validator, same as backup.ts, no schema library). Prices
 * are pesos strings ("89.00") and become integer centavos only here.
 */
import { MAX_GROUP_NAME, MAX_OPTION_NAME, cleanOptionGroups } from './options.ts';
import { MAX_CATEGORY_NAME, MAX_PRODUCT_NAME, type ProductInput } from './product.ts';
import { parsePesos } from './money.ts';
import type { OptionGroup, Product } from './types.ts';

export const TEMPLATE_VERSION = 1;

export interface TemplateOption {
  name: string;
  /** Pesos, e.g. "20.00". */
  priceDelta: string;
  isDefault?: boolean;
}

export interface TemplateGroup {
  name: string;
  required: boolean;
  multi: boolean;
  options: TemplateOption[];
}

export interface TemplateProduct {
  /** "<template key>/<product slug>", stable across template versions. */
  templateKey: string;
  name: string;
  category: string;
  /** Pesos, e.g. "89.00". */
  basePrice: string;
  optionGroups?: TemplateGroup[];
}

export interface StarterTemplate {
  templateVersion: number;
  key: string;
  name: string;
  /** One line for the template card, e.g. "Milktea, fruit tea and snacks". */
  description?: string;
  /** Free text kept in the file (e.g. "prices are placeholders"). Not shown. */
  note?: string;
  /**
   * True when the prices are the seller's real prices (the interim seed menu,
   * DECISIONS D41): products are saved without "Check price".
   */
  pricesConfirmed?: boolean;
  categories: string[];
  products: TemplateProduct[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const PESOS = /^\d+(\.\d{2})?$/;

/**
 * Product templateKeys start with the template key, minus a trailing version:
 * "milktea" → "milktea/…", "seed-v1" → "seed/…". The version can then change
 * without changing the keys that "Already added" dedupe relies on.
 */
export function templateKeyPrefix(key: string): string {
  return `${key.replace(/-v\d+$/, '')}/`;
}

/** Strict template price: "89" or "89.00" (no ₱, no commas: templates are written by us). */
function templatePrice(v: unknown): number | null {
  return isStr(v) && PESOS.test(v) ? parsePesos(v) : null;
}

/** Problems in a template file; [] = valid. Messages name the product for quick fixing. */
export function templateProblems(raw: unknown): string[] {
  if (!isObj(raw)) return ['template is not an object'];
  const p: string[] = [];
  if (raw.templateVersion !== TEMPLATE_VERSION) p.push(`templateVersion must be ${TEMPLATE_VERSION}`);
  if (!isStr(raw.key) || !/^[a-z0-9-]+$/.test(raw.key)) p.push('key must be lowercase letters, digits or dashes');
  if (!isStr(raw.name) || !raw.name.trim()) p.push('name is required');
  if (raw.description !== undefined && !isStr(raw.description)) p.push('description must be text');
  if (raw.note !== undefined && !isStr(raw.note)) p.push('note must be text');
  if (raw.pricesConfirmed !== undefined && typeof raw.pricesConfirmed !== 'boolean') p.push('pricesConfirmed must be true/false');
  const categories = Array.isArray(raw.categories) && raw.categories.every(isStr) ? raw.categories : null;
  if (!categories || categories.length === 0) p.push('categories must be a non-empty list of names');
  else if (categories.some((c) => !c.trim() || c.length > MAX_CATEGORY_NAME)) p.push('a category name is blank or too long');
  if (!Array.isArray(raw.products) || raw.products.length === 0) return [...p, 'products must be a non-empty list'];

  const keys = new Set<string>();
  const prefix = isStr(raw.key) ? templateKeyPrefix(raw.key) : '';
  for (const [i, prod] of raw.products.entries()) {
    const at = isObj(prod) && isStr(prod.name) ? `"${prod.name}"` : `product #${i + 1}`;
    if (!isObj(prod)) {
      p.push(`${at} is not an object`);
      continue;
    }
    if (!isStr(prod.name) || !prod.name.trim() || prod.name.length > MAX_PRODUCT_NAME) p.push(`${at}: name is blank or too long`);
    if (!isStr(prod.templateKey) || !prefix || !prod.templateKey.startsWith(prefix)) {
      p.push(`${at}: templateKey must start with "${prefix || `${String(raw.key)}/`}"`);
    } else if (keys.has(prod.templateKey)) p.push(`${at}: templateKey ${prod.templateKey} is used twice`);
    else keys.add(prod.templateKey);
    if (!isStr(prod.category) || !categories?.includes(prod.category)) p.push(`${at}: category must be one of the listed categories`);
    if (templatePrice(prod.basePrice) === null) p.push(`${at}: basePrice must look like "89.00"`);
    if (prod.optionGroups !== undefined) {
      if (!Array.isArray(prod.optionGroups)) {
        p.push(`${at}: optionGroups must be a list`);
        continue;
      }
      p.push(...groupProblems(at, prod.optionGroups));
    }
  }
  return p;
}

function groupProblems(at: string, groups: unknown[]): string[] {
  const p: string[] = [];
  for (const g of groups) {
    if (!isObj(g) || !isStr(g.name) || !g.name.trim() || g.name.length > MAX_GROUP_NAME) {
      p.push(`${at}: an option group has no valid name`);
      continue;
    }
    if (typeof g.required !== 'boolean' || typeof g.multi !== 'boolean') p.push(`${at}: ${g.name} needs required and multi`);
    if (!Array.isArray(g.options) || g.options.length === 0) {
      p.push(`${at}: ${g.name} needs options`);
      continue;
    }
    for (const o of g.options) {
      if (!isObj(o) || !isStr(o.name) || !o.name.trim() || o.name.length > MAX_OPTION_NAME) p.push(`${at}: ${g.name} has an option with no valid name`);
      else if (templatePrice(o.priceDelta) === null) p.push(`${at}: ${g.name} ${o.name} priceDelta must look like "20.00"`);
      else if (o.isDefault !== undefined && typeof o.isDefault !== 'boolean') p.push(`${at}: ${g.name} ${o.name} isDefault must be true/false`);
    }
    if (g.multi === false && g.options.filter((o) => isObj(o) && o.isDefault === true).length > 1) {
      p.push(`${at}: ${g.name} is choose-one but has more than one default`);
    }
  }
  return p;
}

/** Narrows after validation; throws with every problem listed (for a bundled template that's a bug). */
export function parseTemplate(raw: unknown): StarterTemplate {
  const problems = templateProblems(raw);
  if (problems.length > 0) throw new Error(`Invalid starter template: ${problems.join('; ')}`);
  return raw as StarterTemplate;
}

export const templateBasePrice = (p: TemplateProduct): number => templatePrice(p.basePrice) ?? 0;

/** Template option groups → product option groups with fresh ids. */
export function templateGroups(p: TemplateProduct, newId: () => string): OptionGroup[] {
  return cleanOptionGroups(
    (p.optionGroups ?? []).map((g, gi) => ({
      id: newId(),
      name: g.name,
      required: g.required,
      multi: g.multi,
      sortOrder: gi,
      options: g.options.map((o) => ({
        id: newId(),
        name: o.name,
        priceDeltaCentavos: templatePrice(o.priceDelta) ?? 0,
        active: true,
        ...(o.isDefault ? { isDefault: true } : {}),
      })),
    })),
  );
}

/** "Size: 16oz, 22oz · Add-ons: Pearls, Nata" for the review checklist. */
export function templateOptionSummary(p: TemplateProduct): string {
  return (p.optionGroups ?? []).map((g) => `${g.name}: ${g.options.map((o) => o.name).join(', ')}`).join(' · ');
}

export interface TemplateReviewRow {
  templateKey: string;
  name: string;
  category: string;
  basePriceCentavos: number;
  optionSummary: string;
  /** A product with this templateKey is already on this phone (HANDOFF_v2 §3.2 dedupe). */
  alreadyAdded: boolean;
}

/** Checklist rows in the template's category order, then product order. */
export function templateReviewRows(
  t: StarterTemplate,
  existing: readonly Pick<Product, 'templateKey'>[],
): TemplateReviewRow[] {
  const have = new Set(existing.flatMap((p) => (p.templateKey ? [p.templateKey] : [])));
  return t.categories.flatMap((category) =>
    t.products
      .filter((p) => p.category === category)
      .map((p) => ({
        templateKey: p.templateKey,
        name: p.name,
        category,
        basePriceCentavos: templateBasePrice(p),
        optionSummary: templateOptionSummary(p),
        alreadyAdded: have.has(p.templateKey),
      })),
  );
}

export interface TemplateChoice {
  checked: boolean;
  /** The price on the review screen (integer centavos). */
  priceCentavos: number;
}

/**
 * Products to save from a reviewed template: only checked rows that aren't
 * already on the phone. needsPriceReview is true unless the seller changed the
 * price on the review screen (HANDOFF_v2 §3.2). Rows without a choice are checked
 * at the template price.
 */
export function productsFromTemplate(
  t: StarterTemplate,
  choices: Readonly<Record<string, TemplateChoice>>,
  existing: readonly Pick<Product, 'templateKey'>[],
  newId: () => string,
): ProductInput[] {
  const rows = templateReviewRows(t, existing);
  return rows.flatMap((row) => {
    const choice = choices[row.templateKey] ?? { checked: true, priceCentavos: row.basePriceCentavos };
    if (!choice.checked || row.alreadyAdded) return [];
    const product = t.products.find((p) => p.templateKey === row.templateKey)!;
    return [
      {
        name: row.name,
        category: row.category,
        priceCentavos: choice.priceCentavos,
        optionGroups: templateGroups(product, newId),
        templateKey: row.templateKey,
        needsPriceReview: !t.pricesConfirmed && choice.priceCentavos === row.basePriceCentavos,
      },
    ];
  });
}

export function countPricesToCheck(products: readonly Pick<Product, 'needsPriceReview' | 'active'>[]): number {
  return products.filter((p) => p.needsPriceReview && p.active).length;
}
