/**
 * Bundled starter menus (HANDOFF_v2 §3.1). Imported as JSON so they ship in
 * the app bundle and work offline. Every file is validated by a unit test;
 * at runtime an invalid one is skipped rather than crashing setup.
 *
 * Coffee, Merienda/Snacks and Bakery are intentionally omitted, not shown as
 * "coming soon" (DECISIONS D39).
 */
import { templateProblems, type StarterTemplate } from '../domain/index.ts';
import carinderia from './carinderia.json';
import milktea from './milktea.json';
import seedMenu from './seed-menu.json';

export const RAW_TEMPLATES: readonly unknown[] = [milktea, carinderia, seedMenu];

const valid = (t: unknown): t is StarterTemplate => templateProblems(t).length === 0;

/** Generic store-type templates (the picker cards). */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = [milktea, carinderia].filter(valid);

/**
 * INTERIM, seller-specific seed (DECISIONS D41): the seller's real menu,
 * offered preselected on first setup when the phone has no products.
 * To be replaced by the template picker.
 */
export const SEED_MENU: StarterTemplate | undefined = valid(seedMenu) ? seedMenu : undefined;

export function findTemplate(key: string): StarterTemplate | undefined {
  return [...STARTER_TEMPLATES, ...(SEED_MENU ? [SEED_MENU] : [])].find((t) => t.key === key);
}
