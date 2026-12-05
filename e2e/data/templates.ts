/**
 * Menus older phones already have, saved from the starter templates the app
 * shipped before v4 (the app no longer has them, specs/v4 F7-02). Kept as
 * fixtures so "Check price", options and menu sharing stay tested.
 */
import { readFileSync } from 'node:fs';

export interface LegacyOption {
  name: string;
  priceDelta: string;
  isDefault?: boolean;
}

export interface LegacyGroup {
  name: string;
  required: boolean;
  multi: boolean;
  options: LegacyOption[];
}

export interface LegacyProduct {
  templateKey: string;
  name: string;
  category: string;
  basePrice: string;
  optionGroups?: LegacyGroup[];
}

/** A starter template as the app shipped it (templateVersion 1). */
export interface LegacyTemplate {
  key: string;
  name: string;
  /** true: the template's prices are real, so nothing needs "Check price". */
  pricesConfirmed?: boolean;
  categories: string[];
  products: LegacyProduct[];
}

function fixture(file: string): LegacyTemplate {
  return JSON.parse(readFileSync(new URL(`./fixtures/${file}.json`, import.meta.url), 'utf8')) as LegacyTemplate;
}

/** The Milktea shop starter menu (placeholder prices, so "Check price" on everything not edited). */
export const MILKTEA_SHOP = fixture('milktea');

/** What the "Milktea template" setup left on a phone: 4 products, Fries' price edited. */
export const MILKTEA_SETUP = { untick: ['Yakult Fruit Tea', 'Siomai (4 pcs)'], prices: { Fries: 65 } };

/** The interim stall menu (DECISIONS D41), as an older phone saved it: stall products under their own ids. */
export const STALL_SEED = fixture('stall-seed');
