import { describe, expect, it } from 'vitest';
import { SLIP_FOOTER } from '../copy.ts';
import { centavosToDisplay } from './money.ts';
import { createOrder, voidOrder } from './order.ts';
import { payGroup } from './payment.ts';
import { orderRef, renderSlipText, renderTestSlip, SLIP_WIDTH, toPrintable, type PrintLine } from './slip.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const GRUMPYS = { fullName: "Grumpy's All Day Breakfast" };
const NOW = '2026-12-05T02:00:00.000Z'; // 10:00 in Manila
const RULE = '-'.repeat(32);

const ids = () => {
  let n = 0;
  return () => `0000000-0000-0000-0000-00000000abc${++n}`;
};

const tapa = [{ productName: 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' as const }];
const texts = (lines: PrintLine[]) => lines.map((l) => l.text);
const lr = (left: string, right: string) => left.padEnd(32 - right.length) + right;

describe('renderSlipText: the printed order slip (specs/v4 F8)', () => {
  it('[F8-13][F8-14][F8-17] a simple paid order, line by line: no customer line, no PAID line, cash and change, the footer', () => {
    const { order, items } = createOrder({ deviceId: 'd', staffName: 'A', lines: tapa, cashReceivedCentavos: 20_000 }, { now: NOW, newId: ids() });
    expect(renderSlipText(order, items, GRUMPYS)).toEqual<PrintLine[]>([
      { text: "Grumpy's All Day Breakfast", bold: true, center: true },
      { text: 'ORDER SLIP', center: true },
      { text: lr('2026-12-05 10:00', `#${orderRef(order.id)}`) },
      { text: RULE },
      { text: lr('1 x Beef Tapa', 'P109.00') },
      { text: RULE },
      { text: lr('Subtotal', 'P109.00') },
      { text: lr('TOTAL', 'P109.00'), bold: true, tall: true },
      { text: lr('Cash', 'P200.00') },
      { text: lr('Change', 'P91.00') },
      { text: RULE },
      { text: 'This is not an official', center: true },
      { text: 'receipt/invoice.', center: true },
    ]);
  });

  it('[F8-13][F8-17] the footer is the slip footer, and there is no "Powered by" line (owner, D73)', () => {
    const { order, items } = createOrder({ deviceId: 'd', staffName: 'A', lines: tapa }, { now: NOW, newId: ids() });
    const all = texts(renderSlipText(order, items, GRUMPYS));
    expect(all.slice(-2).join(' ')).toBe(SLIP_FOOTER);
    expect(all.join('\n')).not.toMatch(/Powered by/i);
  });

  it('[F8-13][F8-17] options go on the next line, indented; the product name stays on the first', () => {
    const order = makeOrder({ grossCentavos: 23_800, netCentavos: 23_800 });
    const item = makeItem({
      productName: 'Milktea',
      displayName: 'Milktea – Okinawa, 700ml, Pearls',
      qty: 2,
      unitPriceCentavos: 11_900,
      lineTotalCentavos: 23_800,
      selectedOptions: [
        { groupName: 'Flavor', optionName: 'Okinawa', priceDeltaCentavos: 0 },
        { groupName: 'Size', optionName: '700ml', priceDeltaCentavos: 2000 },
        { groupName: 'Add-ons', optionName: 'Pearls', priceDeltaCentavos: 1000 },
      ],
    });
    const all = texts(renderSlipText(order, [item], GRUMPYS));
    const at = all.indexOf(lr('2 x Milktea', 'P238.00'));
    expect(at).toBeGreaterThan(0);
    expect(all[at + 1]).toBe('  Okinawa, 700ml, Pearls');
  });

  it('[F8-13][F8-17] a long name wraps inside 32 columns, with the line total on its last line', () => {
    const name = 'Extra Large Special Combo Breakfast with Garlic Rice and Two Eggs';
    const order = makeOrder({ grossCentavos: 1_234_500, netCentavos: 1_234_500 });
    const item = makeItem({ productName: name, displayName: name, unitPriceCentavos: 1_234_500, lineTotalCentavos: 1_234_500 });
    const all = texts(renderSlipText(order, [item], GRUMPYS));
    const first = all.findIndex((t) => t.startsWith('1 x Extra'));
    const last = all.findIndex((t) => t.endsWith('P12,345.00'));
    expect(last).toBeGreaterThan(first);
    expect(all.slice(first, last + 1).join(' ').replace(/\s+P12,345\.00$/, '').replace(/\s+/g, ' ')).toBe(`1 x ${name}`);
  });

  it('[F8-13][F8-16][F8-17] Senior/PWD: subtotal, the discount and the total; never the beneficiary’s name or ID', () => {
    const { order, items } = createOrder(
      {
        deviceId: 'd',
        staffName: 'A',
        lines: [
          { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' },
          { productName: 'Iced tea', unitPriceCentavos: 3500, qty: 2, discountType: 'none' },
        ],
        beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-12345' }],
      },
      { now: NOW, newId: ids() },
    );
    const money = (c: number) => toPrintable(centavosToDisplay(c));
    const all = texts(renderSlipText(order, items, GRUMPYS));
    expect(order.discountCentavos).toBeGreaterThan(0);
    const sub = all.indexOf(lr('Subtotal', money(order.grossCentavos)));
    expect(all[sub + 1]).toBe(lr('Senior discount 20%', `-${money(order.discountCentavos)}`));
    expect(all[sub + 2]).toBe(lr('TOTAL', money(order.netCentavos)));
    expect(all.join('\n')).not.toMatch(/Lola|Nena|SC-12345/);
  });

  it('[F8-13][F8-17] an unpaid order shows the customer and UNPAID, inverted, with no cash lines', () => {
    const { order, items } = createOrder(
      { deviceId: 'd', staffName: 'A', businessId: 'grumpys', lines: tapa, payLater: true, customerLabel: 'Ate Joy' },
      { now: NOW, newId: ids() },
    );
    const lines = renderSlipText(order, items, GRUMPYS);
    expect(lines[3]).toEqual({ text: 'Customer: Ate Joy' });
    expect(lines).toContainEqual({ text: ' UNPAID ', bold: true, tall: true, invert: true, center: true });
    expect(texts(lines).some((t) => /^(Cash|Change|PAID)\b/.test(t))).toBe(false);
  });

  it('[F8-13][F8-17] the slip never says PAID or REPRINT (owner, 2026-12-09)', () => {
    const { order, items } = createOrder({ deviceId: 'd', staffName: 'A', lines: tapa }, { now: NOW, newId: ids() });
    const all = texts(renderSlipText(order, items, GRUMPYS)).map((t) => t.trim());
    expect(all).not.toContain('PAID');
    expect(all).not.toContain('REPRINT');
  });

  it('[F8-13][F8-17] paid together: the group’s cash and change, and a line saying so', () => {
    const make = (n: number) =>
      createOrder({ deviceId: 'd', staffName: 'A', lines: [{ productName: 'Lomi', unitPriceCentavos: n, qty: 1, discountType: 'none' }], payLater: true, customerLabel: 'Ate Joy' }, { now: NOW, newId: ids() });
    const [a, b] = [make(9000), make(10_000)];
    const paid = payGroup([a.order, b.order], { cash: 20_000, now: NOW, newId: () => 'grp-1' });
    const all = texts(renderSlipText(paid.orders[0]!, a.items, GRUMPYS, { group: paid.groups[0] }));
    expect(all).toContain(lr('Cash', 'P200.00'));
    expect(all).toContain(lr('Change', 'P10.00'));
    expect(all.join(' ').replace(/\s+/g, ' ')).toContain('Paid together with 1 other order');
  });

  it('[F8-13][F8-17] lines removed from an unpaid order are not printed; a voided order says VOIDED', () => {
    const { order, items } = createOrder({ deviceId: 'd', staffName: 'A', lines: tapa }, { now: NOW, newId: ids() });
    const gone = makeItem({ productName: 'Removed Lomi', removed: true });
    const voided = voidOrder(order, 'Wrong order', NOW);
    const all = texts(renderSlipText(voided, [...items, gone], GRUMPYS));
    expect(all.join('\n')).not.toContain('Removed Lomi');
    expect(all).toContain('*** VOIDED ***');
  });

  it('[F8-14][F8-17] no line is ever wider than 32 columns, whatever the names and amounts', () => {
    const long = 'Supercalifragilisticexpialidocious-and-then-some-more';
    const order = makeOrder({
      customerLabel: `Tita ${long}`,
      grossCentavos: 999_999_999,
      netCentavos: 999_999_999,
      cashReceivedCentavos: 1_000_000_000,
      changeCentavos: 1,
    });
    const item = makeItem({
      productName: long,
      displayName: long,
      qty: 120,
      lineTotalCentavos: 999_999_999,
      selectedOptions: [{ groupName: 'G', optionName: `${long} ${long}`, priceDeltaCentavos: 0 }],
    });
    const lines = renderSlipText(order, [item], { fullName: `${long} ${long}` });
    expect(SLIP_WIDTH).toBe(32);
    for (const l of lines) expect(l.text.length, l.text).toBeLessThanOrEqual(32);
  });
});

describe('toPrintable: what the PT-210 can print (specs/v4 F8-15, D73)', () => {
  it('[F8-15][F8-17] ₱ becomes P, accents go, punctuation becomes ASCII, anything else is "?"', () => {
    expect(toPrintable('Piña Colada ₱120.00')).toBe('Pina Colada P120.00');
    expect(toPrintable('ÑANDÚ Café crème')).toBe('NANDU Cafe creme');
    expect(toPrintable('Milktea – Okinawa · 700ml — “big” ‘x’ … ×2')).toBe('Milktea - Okinawa - 700ml - "big" \'x\' ... x2');
    expect(toPrintable('Burger 🍔 ok')).toBe('Burger ? ok');
  });

  it('[F8-15][F8-17] the result is always printable ASCII (Chinese mode would swallow a byte ≥ 0x80)', () => {
    const out = toPrintable('ñ₱·–—“”‘’…× 漢字 émoji 🍔\tnew\nline');
    expect(out).toMatch(/^[\x20-\x7e]*$/);
  });

  it('[F8-15][F8-17] every printed line is printable ASCII', () => {
    const name = 'Piña Colada – Large';
    const order = makeOrder({ customerLabel: 'Ate Niña' });
    const lines = renderSlipText(order, [makeItem({ productName: name, displayName: name })], { fullName: 'Café Ñora' });
    for (const l of lines) expect(l.text).toMatch(/^[\x20-\x7e]*$/);
    expect(texts(lines)).toContain('Customer: Ate Nina');
  });
});

describe('renderTestSlip (specs/v4 F8-01)', () => {
  it('[F8-01][F8-17] names the app and the printer, shows bold and double height, fits 32 columns', () => {
    const lines = renderTestSlip('PT-210', NOW);
    expect(lines[0]).toEqual({ text: 'TalaKita test print', bold: true, center: true });
    expect(texts(lines)).toContain('Printer: PT-210');
    expect(texts(lines)).toContain('2026-12-05 10:00');
    expect(lines).toContainEqual({ text: lr('TOTAL', 'P120.00'), bold: true, tall: true });
    for (const l of lines) expect(l.text).toMatch(/^[\x20-\x7e]{0,32}$/);
  });
});
