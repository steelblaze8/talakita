/** The app's bundled starter menus, for seeding products "as if saved from a template". */
import { readFileSync } from 'node:fs';
import { templateProblems, type StarterTemplate } from '../../src/domain/index.ts';

/** Reads src/templates/<file>.json (Node can't import it like Vite does) and validates it like the app. */
function template(file: string): StarterTemplate {
  const t: unknown = JSON.parse(readFileSync(new URL(`../../src/templates/${file}.json`, import.meta.url), 'utf8'));
  const problems = templateProblems(t);
  if (problems.length > 0) throw new Error(`${file}.json: ${problems.join('; ')}`);
  return t as StarterTemplate;
}

export const MILKTEA_SHOP = template('milktea');

/** What the "Milktea template" setup leaves on the phone: 4 products, Fries' price edited. */
export const MILKTEA_SETUP = { untick: ['Yakult Fruit Tea', 'Siomai (4 pcs)'], prices: { Fries: 65 } };

/** The interim stall menu (DECISIONS D41), as an older phone saved it: stall products under their own ids. */
export const STALL_SEED = template('seed-menu');
