import { describe, expect, it } from 'vitest';
import { CSV_BOM } from './csv.ts';
import { SAMPLE_MENU_CSV, parseCsvRows, parseMenuCsv, planMenuCsv, type MenuCsvRow } from './menuCsv.ts';
import { makeProduct } from './testing/fixtures.ts';

const rowsOf = (text: string): MenuCsvRow[] => {
  const r = parseMenuCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r.rows;
};

describe('parseCsvRows', () => {
  it('handles BOM, quotes, escaped quotes, commas and newlines in fields, CRLF and LF, blank lines', () => {
    const text = `${CSV_BOM}a,b\r\n"x, y","say ""hi"""\n"two\nlines",z\r\n\r\n,\n`;
    expect(parseCsvRows(text)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', 'z'],
    ]);
  });

  it('keeps a last line without a newline and empty trailing fields', () => {
    expect(parseCsvRows('a,b,c\n1,,')).toEqual([
      ['a', 'b', 'c'],
      ['1', '', ''],
    ]);
  });
});

describe('parseMenuCsv (HANDOFF_v2 §3.5)', () => {
  it('reads every peso format, case-insensitive headers in any order, optional active', () => {
    const rows = rowsOf(
      'Price,NAME,Category,Active\n89,A,Drinks,yes\n89.5,B,Drinks,\n89.50,C,Drinks,no\n₱89.50,D,Drinks,Y\n"1,089.00",E,Trays,oo\n',
    );
    expect(rows.map((r) => [r.line, r.name, r.category, r.priceCentavos, r.active, r.error])).toEqual([
      [2, 'A', 'Drinks', 8900, true, undefined],
      [3, 'B', 'Drinks', 8950, true, undefined],
      [4, 'C', 'Drinks', 8950, false, undefined],
      [5, 'D', 'Drinks', 8950, true, undefined],
      [6, 'E', 'Trays', 108_900, true, undefined],
    ]);
  });

  it('works without the active column and fills a blank category', () => {
    expect(rowsOf('name,category,price\n  Pancit   Canton ,, 120 \n')).toMatchObject([
      { name: 'Pancit Canton', category: 'Other', priceCentavos: 12_000, active: true },
    ]);
  });

  it('flags bad rows with a reason and keeps the good ones', () => {
    const rows = rowsOf(
      `name,category,price,active\n,Food,10\nRice,Food,\nTea,Drinks,abc\nJuice,Drinks,1.234\nX,Drinks,10,maybe\n${'n'.repeat(61)},A,1\nY,${'c'.repeat(31)},1\nOK,Drinks,35\n`,
    );
    expect(rows.map((r) => r.error ?? 'ok')).toEqual([
      'Missing name',
      'Missing price',
      'Invalid price "abc"',
      'Invalid price "1.234"',
      'Active must be yes or no, not "maybe"',
      'Name longer than 60 characters',
      'Category longer than 30 characters',
      'ok',
    ]);
  });

  it('needs a header with name, category and price', () => {
    expect(parseMenuCsv('')).toEqual({ ok: false, error: 'The file is empty.' });
    expect(parseMenuCsv('name,price\nA,1')).toEqual({
      ok: false,
      error: 'The first line must name the columns: name, category, price (missing: category).',
    });
  });

  it('the sample file parses cleanly', () => {
    const rows = rowsOf(SAMPLE_MENU_CSV);
    expect(rows.every((r) => !r.error)).toBe(true);
    expect(rows.map((r) => r.name)).toContain('Sinigang, pork');
  });
});

describe('planMenuCsv: duplicates Skip or Update price', () => {
  const existing = [
    makeProduct({ id: 'p-adobo', name: 'Adobo', category: 'Meals', priceCentavos: 9000 }),
    makeProduct({ id: 'p-tea', name: 'Iced Tea', category: 'Drinks', priceCentavos: 2500 }),
  ];
  const rows = rowsOf('name,category,price,active\n adobo ,MEALS,95\nIced tea,Drinks,30,no\nSisig,Meals,120\nsisig,meals,130\nBad,Meals,x\nTea,Snacks,20,no\n');

  it('skip: only new products are added; duplicates, repeats and bad rows counted', () => {
    expect(planMenuCsv(rows, existing, 'skip')).toEqual({
      toAdd: [
        { name: 'Sisig', category: 'Meals', priceCentavos: 12_000 },
        { name: 'Tea', category: 'Snacks', priceCentavos: 2000, active: false },
      ],
      toUpdate: [],
      duplicates: 2,
      invalid: 1,
      repeated: 1,
    });
  });

  it('update: duplicates get the file price (and visibility)', () => {
    expect(planMenuCsv(rows, existing, 'update').toUpdate).toEqual([
      { id: 'p-adobo', priceCentavos: 9500, active: true },
      { id: 'p-tea', priceCentavos: 3000, active: false },
    ]);
  });
});
