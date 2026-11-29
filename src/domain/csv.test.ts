import { describe, expect, it } from 'vitest';
import {
  CSV_BOM,
  csvCell,
  csvFilename,
  ordersCsv,
  rangeSlug,
  salesCsv,
  seniorPwdLogCsv,
  toCsv,
} from './csv.ts';
import { quarterSlug } from './time.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const range = { fromKey: '2026-04-01', toKey: '2026-04-30' };

/** Minimal RFC 4180 parser so tests check what Excel will actually see. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else cell += ch;
  }
  return rows;
}

const body = (csv: string): string[][] => parseCsv(csv.slice(CSV_BOM.length));

describe('csv basics (§7.1)', () => {
  it('starts with a UTF-8 BOM and uses CRLF', () => {
    const csv = toCsv(['a', 'b'], [['1', '2']]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toBe('﻿a,b\r\n1,2\r\n');
  });

  it.each([
    ['plain', 'plain'],
    ['has,comma', '"has,comma"'],
    ['say "hi"', '"say ""hi"""'],
    ['line\nbreak', '"line\nbreak"'],
    ['cr\rhere', '"cr\rhere"'],
    ['Niño ₱', 'Niño ₱'],
  ])('quotes %j as %s', (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it.each([
    ['=HYPERLINK("http://x","click")', `"'=HYPERLINK(""http://x"",""click"")"`],
    ['+1+1', "'+1+1"],
    ['-cmd', "'-cmd"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tTab', "'\tTab"],
    ['\rcr', `"'\rcr"`],
  ])('neutralises formula-like text %j', (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it.each(['-2.01', '0.00', '120.00', '-5', 'Halo-halo', 'a=b'])('leaves %j alone', (input) => {
    expect(csvCell(input)).toBe(input);
  });

  it('neutralises a hostile product name in a real export', () => {
    const csv = toCsv(['product'], [['=1+2']]);
    expect(body(csv)).toEqual([['product'], ["'=1+2"]]);
  });

  it('formats numbers and booleans', () => {
    expect(csvCell(3)).toBe('3');
    expect(csvCell(true)).toBe('yes');
    expect(csvCell(false)).toBe('no');
  });

  it('awkward product names survive a round trip', () => {
    const name = 'Halo-halo, "special"\nlarge';
    expect(body(toCsv(['product'], [[name]]))).toEqual([['product'], [name]]);
  });
});

describe('filenames', () => {
  it('uses the range or quarter label', () => {
    expect(rangeSlug(range)).toBe('2026-04-01_to_2026-04-30');
    expect(rangeSlug({ fromKey: '2026-04-10', toKey: '2026-04-10' })).toBe('2026-04-10');
    expect(csvFilename('sales', rangeSlug(range))).toBe('talakita-sales-2026-04-01_to_2026-04-30.csv');
    expect(csvFilename('senior-pwd-log', quarterSlug({ year: 2026, quarter: 2 }))).toBe(
      'talakita-senior-pwd-log-2026-Q2.csv',
    );
  });
});

describe('export files', () => {
  const o1 = makeOrder({
    id: 'o1',
    createdAt: '2026-04-10T04:05:00.000Z', // 12:05 Manila
    staffName: "Ana's phone",
    grossCentavos: 19_000,
    discountCentavos: 2400,
    netCentavos: 16_600,
  });
  const o2 = makeOrder({
    id: 'o2',
    createdAt: '2026-04-09T23:00:00.000Z', // 07:00 Apr 10 Manila — earlier
    voided: true,
    voidReason: 'Wrong, re-entered',
  });
  const outside = makeOrder({ id: 'o3', createdAt: '2026-05-01T04:00:00.000Z' });
  const items = [
    makeItem({ orderId: 'o1', productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, lineTotalCentavos: 12_000, discountType: 'senior', discountCentavos: 2400 }),
    makeItem({ orderId: 'o1', productName: 'Iced tea, large', unitPriceCentavos: 3500, qty: 2, lineTotalCentavos: 7000 }),
    makeItem({ orderId: 'o2', productName: 'Lomi', unitPriceCentavos: 1003, qty: 1, lineTotalCentavos: 1003 }),
    makeItem({ orderId: 'o3', productName: 'Outside' }),
  ];

  it('sales: one row per item, order columns repeated, pesos with 2 decimals, Manila dates', () => {
    expect(body(salesCsv([o1, o2, outside], items, range))).toEqual([
      ['order_id', 'date', 'staff', 'product', 'options', 'unit_price', 'qty', 'line_total', 'discount_type', 'discount', 'voided', 'void_reason'],
      ['o2', '2026-04-10 07:00', "Ana's phone", 'Lomi', '', '10.03', '1', '10.03', 'none', '0.00', 'yes', 'Wrong, re-entered'],
      ['o1', '2026-04-10 12:05', "Ana's phone", 'Pancit', '', '120.00', '1', '120.00', 'senior', '24.00', 'no', ''],
      ['o1', '2026-04-10 12:05', "Ana's phone", 'Iced tea, large', '', '35.00', '2', '70.00', 'none', '0.00', 'no', ''],
    ]);
  });

  it('orders: one row per order', () => {
    expect(body(ordersCsv([o1, o2, outside], range))).toEqual([
      ['order_id', 'date', 'staff', 'gross', 'discount', 'net', 'voided', 'void_reason'],
      ['o2', '2026-04-10 07:00', "Ana's phone", '100.00', '0.00', '100.00', 'yes', 'Wrong, re-entered'],
      ['o1', '2026-04-10 12:05', "Ana's phone", '190.00', '24.00', '166.00', 'no', ''],
    ]);
  });

  it('senior/PWD log joins multiple people with "; "', () => {
    const csv = seniorPwdLogCsv([
      {
        orderId: 'o1',
        createdAt: '2026-04-10T04:05:00.000Z',
        types: ['pwd', 'senior'],
        names: ['Lola Nena', 'Juan'],
        idNumbers: ['SC-1'],
        items: ['Meal A ×1', 'Meal B ×1'],
        discountedGrossCentavos: 18_000,
        discountCentavos: 3600,
        netCentavos: 14_400,
      },
    ]);
    expect(body(csv)).toEqual([
      ['date', 'type', 'name', 'id_number', 'discounted_items', 'discounted_gross', 'discount', 'net'],
      ['2026-04-10 12:05', 'pwd; senior', 'Lola Nena; Juan', 'SC-1', 'Meal A ×1; Meal B ×1', '180.00', '36.00', '144.00'],
    ]);
  });

  it('log CSV: details kept on another phone say so in the name column', () => {
    const csv = seniorPwdLogCsv([
      {
        orderId: 'o2',
        createdAt: '2026-04-10T04:05:00.000Z',
        types: ['senior'],
        names: [],
        idNumbers: [],
        recordedOn: "Recorded on Ben's phone",
        items: ['Meal A ×1'],
        discountedGrossCentavos: 9500,
        discountCentavos: 1900,
        netCentavos: 7600,
      },
    ]);
    expect(body(csv)[1]).toEqual(['2026-04-10 12:05', 'senior', "Recorded on Ben's phone", '', 'Meal A ×1', '95.00', '19.00', '76.00']);
  });

  it('orders without items produce no sales rows', () => {
    expect(body(salesCsv([o1], [], range))).toHaveLength(1);
  });
});
