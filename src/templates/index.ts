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

export const RAW_TEMPLATES: readonly unknown[] = [milktea, carinderia];

export const STARTER_TEMPLATES: readonly StarterTemplate[] = RAW_TEMPLATES.filter(
  (t): t is StarterTemplate => templateProblems(t).length === 0,
);

export function findTemplate(key: string): StarterTemplate | undefined {
  return STARTER_TEMPLATES.find((t) => t.key === key);
}
