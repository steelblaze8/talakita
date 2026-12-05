import { describe, expect, it } from 'vitest';
import { POWERED_BY } from '../config/brand.ts';
import { SLIP_FOOTER } from '../copy.ts';
import { voidOrder, createOrder } from './order.ts';
import { buildSlip, discountLabel, orderRef, slipToText } from './slip.ts';

const ids = () => {
  let n = 0;
  return () => `0000000-0000-0000-0000-00000000abc${++n}`;
};

function caseA(cash?: number) {
  return createOrder(
    {
      deviceId: 'd',
      staffName: "Ana's phone",
      lines: [
        { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' },
        { productName: 'Iced tea', unitPriceCentavos: 3500, qty: 2, discountType: 'none' },
      ],
      beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-1' }],
      ...(cash !== undefined ? { cashReceivedCentavos: cash } : {}),
    },
    { now: '2026-04-10T04:05:00.000Z', newId: ids() },
  );
}

describe('buildSlip', () => {
  it('has everything the seller and customer need, plus the footer', () => {
    const { order, items } = caseA(20_000);
    const slip = buildSlip(order, items, "Aling Nena's");
    expect(slip).toMatchObject({
      title: 'Order slip',
      businessName: "Aling Nena's",
      dateTime: '2026-04-10 12:05',
      staffName: "Ana's phone",
      orderRef: '00ABC1',
      grossCentavos: 19_000,
      discountCentavos: 2400,
      netCentavos: 16_600,
      cashCentavos: 20_000,
      changeCentavos: 3400,
      voided: false,
      poweredBy: POWERED_BY,
      footer: SLIP_FOOTER,
    });
    expect(slip.lines).toEqual([
      { name: 'Pancit', qty: 1, unitPriceCentavos: 12_000, lineTotalCentavos: 12_000, discount: { label: 'Senior discount 20%', amountCentavos: 2400 } },
      { name: 'Iced tea', qty: 2, unitPriceCentavos: 3500, lineTotalCentavos: 7000 },
    ]);
  });

  it('omits cash/change when not entered and carries void info', () => {
    const { order, items } = caseA();
    const slip = buildSlip(voidOrder(order, 'Wrong order', '2026-04-10T05:00:00.000Z'), items, 'X');
    expect(slip).not.toHaveProperty('cashCentavos');
    expect(slip).toMatchObject({ voided: true, voidReason: 'Wrong order' });
  });

  it('labels and refs', () => {
    expect(discountLabel('pwd')).toBe('PWD discount 20%');
    expect(orderRef('3f2a9c1e-aaaa-bbbb-cccc-1234567890ab')).toBe('7890AB');
  });
});

describe('slipToText (58 mm, Phase 2 hook)', () => {
  it('fits 32 columns and ends with the footer', () => {
    const { order, items } = caseA(20_000);
    // A fixed attribution line keeps this snapshot free of the developer's name (tests/brand-guard.test.ts).
    const slip = { ...buildSlip(order, items, "Aling Nena's Carinderia sa Kanto ng Mabini"), poweredBy: 'Powered by App · Dev' };
    const text = slipToText(slip);
    const lines = text.split('\n');
    expect(lines.every((l) => l.length <= 32)).toBe(true);
    expect(text).toContain('AMOUNT DUE');
    expect(lines.at(-2)).toBe('This is not an official');
    expect(lines.at(-1)).toBe('receipt/invoice.');
    expect(text).toMatchInlineSnapshot(`
      "Aling Nena's Carinderia sa Kanto
                 ng Mabini
                 ORDER SLIP
      --------------------------------
      2026-04-10 12:05         #00ABC1
      Ana's phone
      --------------------------------
      1 x Pancit               ₱120.00
        Senior discount 20%    -₱24.00
      2 x Iced tea              ₱70.00
        @ ₱35.00
      --------------------------------
      Gross                    ₱190.00
      Discount                 -₱24.00
      AMOUNT DUE               ₱166.00
      Cash                     ₱200.00
      Change                    ₱34.00
                    PAID
      --------------------------------
      Powered by App · Dev
      This is not an official
      receipt/invoice."
    `);
  });

  it('wraps long names, marks voided slips, skips discount rows when none', () => {
    const { order, items } = createOrder(
      { deviceId: 'd', staffName: 's', lines: [{ productName: 'Super-long-special-halo-halo-with-everything on top', unitPriceCentavos: 15_000, qty: 1, discountType: 'none' }] },
      { now: '2026-04-10T04:05:00.000Z', newId: ids() },
    );
    const text = slipToText(buildSlip(voidOrder(order, 'Mistake', '2026-04-10T05:00:00.000Z'), items, 'B'), 32);
    expect(text.split('\n').every((l) => l.length <= 32)).toBe(true);
    expect(text).toContain('*** VOIDED ***');
    expect(text).toContain('Mistake');
    expect(text).not.toContain('Gross');
  });
});

describe('payment status on the slip (specs/v4 F3-09)', () => {
  it('[F3-09] shows the business full name, the customer and PAID or UNPAID, in the text slip too', () => {
    const now = '2026-12-05T02:00:00.000Z';
    const lines = [{ productName: 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' as const }];
    const unpaid = createOrder({ deviceId: 'd', staffName: 'A', businessId: 'grumpys', lines, payLater: true, customerLabel: 'Ate Joy' }, { now, newId: ids() });
    const slip = buildSlip(unpaid.order, unpaid.items, "Grumpy's Milk Tea & Snacks");
    expect(slip).toMatchObject({ businessName: "Grumpy's Milk Tea & Snacks", customer: 'Ate Joy', status: 'UNPAID' });
    const text = slipToText(slip);
    expect(text).toContain('UNPAID');
    expect(text).toContain('Customer: Ate Joy');
    const paid = createOrder({ deviceId: 'd', staffName: 'A', lines, cashReceivedCentavos: 20_000 }, { now, newId: ids() });
    const paidSlip = buildSlip(paid.order, paid.items, 'Food Stall');
    expect(paidSlip).toMatchObject({ status: 'PAID', cashCentavos: 20_000, changeCentavos: 9100 });
    expect(paidSlip).not.toHaveProperty('customer');
    expect(slipToText(paidSlip)).toMatch(/\bPAID\b/);
  });
});

describe('paid together (specs/v4 F4-05)', () => {
  it('[F4-05] an order paid with others says so, with the group’s cash and change', async () => {
    const { payGroup } = await import('./payment.ts');
    const now = '2026-12-05T02:00:00.000Z';
    const make = (n: number) =>
      createOrder({ deviceId: 'd', staffName: 'A', lines: [{ productName: 'Lomi', unitPriceCentavos: n, qty: 1, discountType: 'none' }], payLater: true, customerLabel: 'Ate Joy' }, { now, newId: ids() });
    const [a, b, c] = [make(9000), make(10_000), make(11_000)];
    const paid = payGroup([a.order, b.order, c.order], { cash: 50_000, now, newId: () => 'grp-1' });
    const slip = buildSlip(paid.orders[0]!, a.items, 'Food Stall', paid.groups[0]);
    expect(slip).toMatchObject({ status: 'PAID', paidTogether: 'Paid together with 2 other orders', cashCentavos: 50_000, changeCentavos: 20_000 });
    expect(slipToText(slip).replace(/\s+/g, ' ')).toContain('Paid together with 2 other orders'); // wrapped at 32 columns
    const two = payGroup([a.order, b.order], { now, newId: () => 'grp-2' });
    expect(buildSlip(two.orders[0]!, a.items, 'Food Stall', two.groups[0])).toMatchObject({ paidTogether: 'Paid together with 1 other order' });
    expect(buildSlip(two.orders[0]!, a.items, 'Food Stall', two.groups[0])).not.toHaveProperty('cashCentavos');
    const alone = payGroup([a.order], { now, newId: () => 'grp-3' });
    expect(buildSlip(alone.orders[0]!, a.items, 'Food Stall', alone.groups[0])).not.toHaveProperty('paidTogether');
  });
});
