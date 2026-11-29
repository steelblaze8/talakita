/**
 * Menu import from CSV (HANDOFF_v2 §3.5): simple products only.
 * Header required, case-insensitive: name, category, price; optional active
 * (yes/no). UTF-8 with or without BOM, comma separator, RFC 4180 quotes.
 * Prices in pesos: 89 · 89.5 · 89.50 · ₱89.50 · 1,089.00.
 */
import { CSV_BOM } from './csv.ts';
import { parsePesos } from './money.ts';
import { DEFAULT_CATEGORY, MAX_CATEGORY_NAME, MAX_PRODUCT_NAME, type ProductInput } from './product.ts';
import type { Product } from './types.ts';

/** RFC 4180-ish parser: quoted fields with "" escapes and embedded commas/newlines; CRLF or LF. */
export function parseCsvRows(text: string): string[][] {
  const src = text.startsWith(CSV_BOM) ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Blank lines (e.g. a trailing newline in Excel exports) are not rows.
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export interface MenuCsvRow {
  /** 1-based line number in the file (header is line 1), for error messages. */
  line: number;
  name: string;
  category: string;
  priceCentavos: number | null;
  active: boolean;
  /** Why this row can't be imported; undefined = valid. */
  error?: string;
}

export type MenuCsvParse = { ok: true; rows: MenuCsvRow[] } | { ok: false; error: string };

const YES = new Set(['yes', 'y', 'true', '1', 'oo']);
const NO = new Set(['no', 'n', 'false', '0', 'hindi']);

export function parseMenuCsv(text: string): MenuCsvParse {
  const [header, ...body] = parseCsvRows(text);
  if (!header) return { ok: false, error: 'The file is empty.' };
  const cols = header.map((h) => h.trim().toLowerCase());
  const idx = { name: cols.indexOf('name'), category: cols.indexOf('category'), price: cols.indexOf('price'), active: cols.indexOf('active') };
  const missing = (['name', 'category', 'price'] as const).filter((k) => idx[k] < 0);
  if (missing.length > 0) {
    return { ok: false, error: `The first line must name the columns: name, category, price (missing: ${missing.join(', ')}).` };
  }
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  const rows = body.map((r, i): MenuCsvRow => {
    const line = i + 2;
    const name = cell(r, idx.name).replace(/\s+/g, ' ');
    const category = cell(r, idx.category).replace(/\s+/g, ' ') || DEFAULT_CATEGORY;
    const priceText = cell(r, idx.price);
    const priceCentavos = parsePesos(priceText);
    const activeText = cell(r, idx.active).toLowerCase();
    const active = activeText === '' || YES.has(activeText) ? true : NO.has(activeText) ? false : null;
    const base = { line, name, category, priceCentavos, active: active ?? true };
    if (!name) return { ...base, error: 'Missing name' };
    if (name.length > MAX_PRODUCT_NAME) return { ...base, error: `Name longer than ${MAX_PRODUCT_NAME} characters` };
    if (category.length > MAX_CATEGORY_NAME) return { ...base, error: `Category longer than ${MAX_CATEGORY_NAME} characters` };
    if (priceCentavos === null) return { ...base, error: priceText ? `Invalid price "${priceText}"` : 'Missing price' };
    if (active === null) return { ...base, error: `Active must be yes or no, not "${cell(r, idx.active)}"` };
    return base;
  });
  return { ok: true, rows };
}

export type DuplicateMode = 'skip' | 'update';

export interface MenuCsvPlan {
  toAdd: ProductInput[];
  /** Existing products whose price (and visibility) the file updates. */
  toUpdate: { id: string; priceCentavos: number; active: boolean }[];
  /** Valid rows matching an existing product (same name + category, case-insensitive). */
  duplicates: number;
  /** Rows with an error (not imported). */
  invalid: number;
  /** Rows repeating an earlier row of the same file (the first one wins). */
  repeated: number;
}

const sameKey = (name: string, category: string) => `${name.trim().toLowerCase()}\u0000${category.trim().toLowerCase()}`;

/** What importing the valid rows would do. Duplicates are skipped or update the price, as the seller chose. */
export function planMenuCsv(rows: readonly MenuCsvRow[], existing: readonly Product[], mode: DuplicateMode): MenuCsvPlan {
  const byKey = new Map(existing.map((p) => [sameKey(p.name, p.category), p]));
  const seen = new Set<string>();
  const plan: MenuCsvPlan = { toAdd: [], toUpdate: [], duplicates: 0, invalid: 0, repeated: 0 };
  for (const r of rows) {
    if (r.error || r.priceCentavos === null) {
      plan.invalid += 1;
      continue;
    }
    const key = sameKey(r.name, r.category);
    if (seen.has(key)) {
      plan.repeated += 1;
      continue;
    }
    seen.add(key);
    const match = byKey.get(key);
    if (match) {
      plan.duplicates += 1;
      if (mode === 'update') plan.toUpdate.push({ id: match.id, priceCentavos: r.priceCentavos, active: r.active });
    } else {
      plan.toAdd.push({ name: r.name, category: r.category, priceCentavos: r.priceCentavos, ...(r.active ? {} : { active: false }) });
    }
  }
  return plan;
}

/** Downloadable example (HANDOFF_v2 §3.5). Shows a quoted name, ₱ and comma prices, and active. */
export const SAMPLE_MENU_CSV =
  `${CSV_BOM}name,category,price,active\r\n` +
  `Adobo with rice,Rice Meals,90,yes\r\n` +
  `"Sinigang, pork",Rice Meals,₱110.00,yes\r\n` +
  `Iced tea,Drinks,25.50,yes\r\n` +
  `Party tray,Specials,"1,089.00",no\r\n`;

export const SAMPLE_MENU_CSV_FILENAME = 'talakita-menu-sample.csv';
