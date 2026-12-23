/**
 * Hard-codes products added in the app (specs/v4 F15):
 *
 *   npm run menu:builtin -- <menu or backup file>
 *
 * The file comes from Products → Share menu. Only products are read from it.
 * Both copies of seed-menu-v4.json get the products the built-in menu lacks.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseBackup, parseSeedMenu, planBuiltIn } from '../src/domain/index.ts';

const FILES = ['src/seed/seed-menu-v4.json', 'specs/v4/seed-menu-v4.json'];

const path = process.argv[2];
if (!path) {
  console.error('Usage: npm run menu:builtin -- <menu or backup file>');
  process.exit(1);
}
const parsed = parseBackup(readFileSync(path, 'utf8'));
if (!parsed.ok) {
  console.error(parsed.error);
  process.exit(1);
}
let text = readFileSync(FILES[0]!, 'utf8').replace(/\r\n/g, '\n');
const plan = planBuiltIn(parseSeedMenu(JSON.parse(text)), parsed.backup.products, parsed.backup.businesses);
for (const s of plan.skipped) console.log(`skipped  ${s}`);
if (plan.add.length === 0) {
  console.log('Nothing to add: the built-in menu already has every product.');
  process.exit(0);
}
// Edited as text, so the hand-made layout of the file stays.
for (const [id, list] of Object.entries(plan.categories)) {
  text = text.replace(new RegExp(`("${id}":\\s*)\\[[^\\]]*\\]`), (_m, head: string) => head + JSON.stringify(list).replaceAll('","', '", "'));
}
const lines = plan.add.map((p) => `    ${JSON.stringify(p)}`).join(',\n');
text = text.replace(/\n {2}\]\s*\}\s*$/, () => `,\n\n${lines}\n  ]\n}\n`);
parseSeedMenu(JSON.parse(text)); // refuse to write a broken menu
for (const f of FILES) writeFileSync(f, text);
for (const p of plan.add) console.log(`added    ${p.name} (${p.category}) ${Object.entries(p.prices).map(([b, c]) => `${b} ₱${c}`).join(', ')}`);
