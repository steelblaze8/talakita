/**
 * Product options (HANDOFF_v2 §2): flavors, sizes, add-ons.
 *
 * A selection maps option-group id → chosen option ids. Unit price = base
 * price + the chosen options' deltas. What was chosen is copied into the
 * order item (SelectedOption snapshot) so later menu edits never change history.
 */
import { sumCentavos } from './money.ts';
import type { OptionGroup, Product, ProductOption, SelectedOption, PricedProduct } from './types.ts';

export class OptionError extends Error {
  override name = 'OptionError';
}

/** groupId → chosen option ids. Missing group = nothing chosen. */
export type OptionSelection = Readonly<Record<string, readonly string[]>>;

/** Separator between product name and options in a display name (en dash, per HANDOFF_v2 §2.3). */
export const DISPLAY_NAME_SEPARATOR = ' – ';
export const MAX_OPTION_NAME = 30;
export const MAX_GROUP_NAME = 30;

export const hasOptions = (p: Pick<Product, 'optionGroups'>): boolean => p.optionGroups.length > 0;

/** Groups in display order (sortOrder, then original position). */
export function sortedGroups(p: Pick<Product, 'optionGroups'>): OptionGroup[] {
  return p.optionGroups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => a.g.sortOrder - b.g.sortOrder || a.i - b.i)
    .map(({ g }) => g);
}

export const activeOptions = (g: OptionGroup): ProductOption[] => g.options.filter((o) => o.active);

/**
 * A group is hidden by hiding all its options (groups have no flag of their
 * own). A required group with nothing to choose doesn't block a sale.
 */
const isRequiredNow = (g: OptionGroup): boolean => g.required && activeOptions(g).length > 0;

/**
 * Preselected options: for a choose-one group its active default (if any);
 * for a choose-several group every active option marked default.
 */
export function defaultSelection(p: Pick<Product, 'optionGroups'>): OptionSelection {
  const sel: Record<string, string[]> = {};
  for (const g of p.optionGroups) {
    const defaults = activeOptions(g).filter((o) => o.isDefault);
    const chosen = g.multi ? defaults : defaults.slice(0, 1);
    if (chosen.length > 0) sel[g.id] = chosen.map((o) => o.id);
  }
  return sel;
}

/**
 * Problems with a selection, in group order; [] = valid.
 * - required choose-one: exactly one; optional choose-one: zero or one
 * - choose-several: zero or more (at least one when marked required), no duplicates
 * - hidden options and unknown ids are refused
 */
export function selectionProblems(p: Pick<Product, 'optionGroups'>, sel: OptionSelection): string[] {
  const problems: string[] = [];
  const groupIds = new Set(p.optionGroups.map((g) => g.id));
  for (const id of Object.keys(sel)) if (!groupIds.has(id)) problems.push('An option group no longer exists');
  for (const g of sortedGroups(p)) {
    const chosen = sel[g.id] ?? [];
    if (new Set(chosen).size !== chosen.length) problems.push(`${g.name}: an option is chosen twice`);
    for (const id of chosen) {
      const opt = g.options.find((o) => o.id === id);
      if (!opt) problems.push(`${g.name}: that option no longer exists`);
      else if (!opt.active) problems.push(`${g.name}: ${opt.name} is not available`);
    }
    if (!g.multi && chosen.length > 1) problems.push(`${g.name}: choose only one`);
    if (isRequiredNow(g) && chosen.length === 0) problems.push(`Choose ${g.name}`);
  }
  return problems;
}

/** Names of required groups with nothing chosen (for "Choose Size, Flavor" on the Add button). */
export function missingRequired(p: Pick<Product, 'optionGroups'>, sel: OptionSelection): string[] {
  return sortedGroups(p)
    .filter((g) => isRequiredNow(g) && (sel[g.id] ?? []).length === 0)
    .map((g) => g.name);
}

/** Chosen options in group sortOrder, then the order options are listed in the group. */
function chosenInOrder(p: Pick<Product, 'optionGroups'>, sel: OptionSelection): { g: OptionGroup; o: ProductOption }[] {
  return sortedGroups(p).flatMap((g) => {
    const chosen = new Set(sel[g.id] ?? []);
    return g.options.filter((o) => chosen.has(o.id)).map((o) => ({ g, o }));
  });
}

/** Snapshot stored on the order item. */
export function selectionSnapshot(p: Pick<Product, 'optionGroups'>, sel: OptionSelection): SelectedOption[] {
  return chosenInOrder(p, sel).map(({ g, o }) => ({
    groupName: g.name,
    optionName: o.name,
    priceDeltaCentavos: o.priceDeltaCentavos,
  }));
}

/** Base price + chosen deltas. */
export function unitPriceFor(p: Pick<PricedProduct, 'priceCentavos' | 'optionGroups'>, sel: OptionSelection): number {
  return sumCentavos([p.priceCentavos, ...chosenInOrder(p, sel).map(({ o }) => o.priceDeltaCentavos)]);
}

/** "Milktea – Okinawa, 700ml, Pearls"; just the product name when nothing is chosen. */
export function displayNameFor(productName: string, snapshot: readonly SelectedOption[]): string {
  const name = productName.trim();
  return snapshot.length === 0 ? name : `${name}${DISPLAY_NAME_SEPARATOR}${snapshot.map((s) => s.optionName).join(', ')}`;
}

/** "Size: 700ml; Flavor: Okinawa; Add-ons: Pearls" (Sales CSV `options` column). */
export function optionsText(snapshot: readonly SelectedOption[]): string {
  return snapshot.map((s) => `${s.groupName}: ${s.optionName}`).join('; ');
}

/** Sorted chosen option ids: the cart's merge key (with productId and discount type). */
export function selectionKey(sel: OptionSelection): string[] {
  return Object.values(sel).flat().sort();
}

/**
 * The selection a long-press adds: the defaults, when they're a complete
 * valid choice. null means a required group has no default → open the sheet.
 */
export function quickAddSelection(p: Pick<Product, 'optionGroups'>): OptionSelection | null {
  const sel = defaultSelection(p);
  return selectionProblems(p, sel).length === 0 ? sel : null;
}

/** Cheapest and dearest valid unit price, for "₱89.00 – ₱129.00". Equal for simple products. */
export function priceRange(p: Pick<PricedProduct, 'priceCentavos' | 'optionGroups'>): { min: number; max: number } {
  let min = p.priceCentavos;
  let max = p.priceCentavos;
  for (const g of p.optionGroups) {
    const deltas = activeOptions(g).map((o) => o.priceDeltaCentavos);
    if (deltas.length === 0) continue;
    if (g.multi) {
      if (g.required) min += Math.min(...deltas);
      max += sumCentavos(deltas);
    } else {
      if (g.required) min += Math.min(...deltas);
      max += Math.max(...deltas);
    }
  }
  return { min, max };
}

/**
 * Validates and normalises option groups from the product editor:
 * trims names, requires them, deltas are integer centavos ≥ 0, at most one
 * default in a choose-one group, and sortOrder follows the list order (the
 * editor's list, built from sortedGroups, is the display order).
 * Throws OptionError with a message the editor can show.
 */
export function cleanOptionGroups(groups: readonly OptionGroup[]): OptionGroup[] {
  return groups.map((g, gi): OptionGroup => {
    const name = g.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new OptionError(`Option group ${gi + 1} needs a name`);
    if (name.length > MAX_GROUP_NAME) throw new OptionError(`"${name}" is too long (max ${MAX_GROUP_NAME})`);
    const options = g.options.map((o): ProductOption => {
      const optName = o.name.trim().replace(/\s+/g, ' ');
      if (!optName) throw new OptionError(`${name}: every option needs a name`);
      if (optName.length > MAX_OPTION_NAME) throw new OptionError(`${name}: "${optName}" is too long (max ${MAX_OPTION_NAME})`);
      if (!Number.isSafeInteger(o.priceDeltaCentavos) || o.priceDeltaCentavos < 0) {
        throw new OptionError(`${name}: ${optName} price must be ₱0.00 or more`);
      }
      return {
        id: o.id,
        name: optName,
        priceDeltaCentavos: o.priceDeltaCentavos,
        active: o.active,
        ...(o.isDefault ? { isDefault: true } : {}),
      };
    });
    const names = options.map((o) => o.name.toLowerCase());
    if (new Set(names).size !== names.length) throw new OptionError(`${name}: two options have the same name`);
    if (!g.multi && options.filter((o) => o.isDefault).length > 1) {
      throw new OptionError(`${name}: choose-one groups can have only one default`);
    }
    return { id: g.id, name, required: g.required, multi: g.multi, sortOrder: gi, options };
  });
}
