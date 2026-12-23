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
  unpaidCsv,
} from './csv.ts';
import { createOrder } from './order.ts';
import { applyEdit, payGroup } from './payment.ts';
import { quarterSlug } from './time.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const range = { fromKey: '2026-04-01', toKey: '2026-04-30' };
const LABELS = { grumpys: "Grumpy's", stall: 'Food Stall' };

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
    expect(body(salesCsv([o1, o2, outside], items, range, LABELS))).toEqual([
      ['order_id', 'date', 'business', 'staff', 'product', 'options', 'unit_price', 'qty', 'line_total', 'discount_type', 'discount', 'voided', 'void_reason', 'note'],
      ['o2', '2026-04-10 07:00', 'Food Stall', "Ana's phone", 'Lomi', '', '10.03', '1', '10.03', 'none', '0.00', 'yes', 'Wrong, re-entered', ''],
      ['o1', '2026-04-10 12:05', 'Food Stall', "Ana's phone", 'Pancit', '', '120.00', '1', '120.00', 'senior', '24.00', 'no', '', ''],
      ['o1', '2026-04-10 12:05', 'Food Stall', "Ana's phone", 'Iced tea, large', '', '35.00', '2', '70.00', 'none', '0.00', 'no', '', ''],
    ]);
  });

  it('orders: one row per order', () => {
    expect(body(ordersCsv([o1, o2, outside], range))).toEqual([
      ['order_id', 'date', 'business', 'staff', 'gross', 'discount', 'net', 'voided', 'void_reason', 'customer', 'payment_status', 'paid_at', 'entered_at', 'payment_group_id', 'payment_method', 'note'],
      ['o2', '2026-04-10 07:00', 'stall', "Ana's phone", '100.00', '0.00', '100.00', 'yes', 'Wrong, re-entered', '', 'paid', '2026-04-10 07:00', '', '', 'cash', ''],
      ['o1', '2026-04-10 12:05', 'stall', "Ana's phone", '190.00', '24.00', '166.00', 'no', '', '', 'paid', '2026-04-10 12:05', '', '', 'cash', ''],
    ]);
  });

  it('senior/PWD log joins multiple people with "; "', () => {
    const csv = seniorPwdLogCsv([
      {
        orderId: 'o1',
        businessId: 'grumpys',
        createdAt: '2026-04-10T04:05:00.000Z',
        types: ['pwd', 'senior'],
        names: ['Lola Nena', 'Juan'],
        idNumbers: ['SC-1'],
        items: ['Meal A ×1', 'Meal B ×1'],
        discountedGrossCentavos: 18_000,
        discountCentavos: 3600,
        netCentavos: 14_400,
      },
    ], LABELS);
    expect(body(csv)).toEqual([
      ['date', 'business', 'type', 'name', 'id_number', 'discounted_items', 'discounted_gross', 'discount', 'net'],
      ['2026-04-10 12:05', "Grumpy's", 'pwd; senior', 'Lola Nena; Juan', 'SC-1', 'Meal A ×1; Meal B ×1', '180.00', '36.00', '144.00'],
    ]);
  });

  it('log CSV: details kept on another phone say so in the name column', () => {
    const csv = seniorPwdLogCsv([
      {
        orderId: 'o2',
        businessId: 'stall',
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
    expect(body(csv)[1]).toEqual(['2026-04-10 12:05', 'stall', 'senior', "Recorded on Ben's phone", '', 'Meal A ×1', '95.00', '19.00', '76.00']);
  });

  it('orders without items produce no sales rows', () => {
    expect(body(salesCsv([o1], [], range))).toHaveLength(1);
  });
});

describe('business, customer and payment columns (specs/v4 F5-07..09)', () => {
  const now = '2026-04-10T04:00:00.000Z'; // 12:00 Manila
  let n = 0;
  const newId = () => `id-${++n}`;
  const line = (productName: string, unitPriceCentavos: number) => ({ productName, unitPriceCentavos, qty: 1, discountType: 'none' as const });
  const owe = (customerLabel: string, businessId: string, at: string, ...lines: ReturnType<typeof line>[]) =>
    createOrder({ deviceId: 'd', staffName: 'A', businessId, lines, payLater: true, customerLabel }, { now: at, newId });

  it('[F5-08] orders CSV: business, customer, payment status, paid_at and payment group', () => {
    const a = owe('Ate Joy', 'grumpys', '2026-04-10T01:00:00.000Z', line('Okinawa', 6900));
    const b = owe('Ate Joy', 'grumpys', '2026-04-10T02:00:00.000Z', line('Beef Tapa', 10_900));
    const c = owe('Kuya Ben', 'stall', '2026-04-10T03:00:00.000Z', line('Hibiscus', 10_000));
    const paid = payGroup([a.order, b.order], { now, newId: () => 'grp-1' }).orders;
    const rows = body(ordersCsv([...paid, c.order], range, LABELS));
    expect(rows[0]!.slice(-7, -2)).toEqual(['customer', 'payment_status', 'paid_at', 'entered_at', 'payment_group_id']);
    expect(rows.slice(1).map((r) => [r[2], ...r.slice(-7, -2)])).toEqual([
      ["Grumpy's", 'Ate Joy', 'paid', '2026-04-10 12:00', '', 'grp-1'],
      ["Grumpy's", 'Ate Joy', 'paid', '2026-04-10 12:00', '', 'grp-1'],
      ['Food Stall', 'Kuya Ben', 'unpaid', '', '', ''],
    ]);
  });

  it('[F5-08] sales CSV: the business on every line; lines removed from an unpaid order are left out', () => {
    const o = owe('Ate Joy', 'grumpys', '2026-04-10T01:00:00.000Z', line('Okinawa', 6900), line('Beef Tapa', 10_900));
    const edit = applyEdit(o.order, o.items, [{ ...line('Okinawa', 6900), itemId: o.items[0]!.id }], { now, newId });
    const rows = body(salesCsv([edit.order], edit.items, range, LABELS));
    expect(rows.slice(1).map((r) => [r[2], r[4]])).toEqual([["Grumpy's", 'Okinawa']]);
  });

  it('[F5-09] Unpaid CSV: customer, business, created_at, items, amount; oldest first; only unpaid, not voided', () => {
    const a = owe('Ate Joy', 'grumpys', '2026-04-10T02:00:00.000Z', line('Okinawa', 6900), line('Beef Tapa', 10_900));
    const b = owe('Kuya Ben', 'stall', '2026-04-09T03:00:00.000Z', line('Hibiscus', 10_000));
    const paidOrder = makeOrder({ id: 'paid' });
    const voided = { ...owe('Zed', 'stall', '2026-04-10T03:00:00.000Z', line('Lomi', 9000)).order, voided: true };
    const rows = body(unpaidCsv([a.order, b.order, paidOrder, voided], [...a.items, ...b.items], LABELS));
    expect(rows).toEqual([
      ['order_id', 'customer', 'business', 'created_at', 'items', 'amount'],
      [b.order.id, 'Kuya Ben', 'Food Stall', '2026-04-09 11:00', 'Hibiscus ×1', '100.00'],
      [a.order.id, 'Ate Joy', "Grumpy's", '2026-04-10 10:00', 'Okinawa ×1; Beef Tapa ×1', '178.00'],
    ]);
    expect(csvFilename('unpaid', '2026-04-10')).toBe('talakita-unpaid-2026-04-10.csv');
  });
});
