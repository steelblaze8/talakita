import { describe, expect, it } from 'vitest';
import { EIGHT_PERCENT_THRESHOLD_CENTAVOS } from './constants.ts';
import { TAX_DISCLAIMER, eightPercentOnYtd, estimateTax, percentageTaxDeadline, salesInRange } from './tax.ts';
import { ordersWorth } from './testing/fixtures.ts';

const Q2_2026 = { year: 2026, quarter: 2 } as const;
const inQ1 = '2026-02-15T04:00:00Z';
const inQ2 = '2026-05-15T04:00:00Z';
const inQ3 = '2026-08-15T04:00:00Z';

describe('worked examples (§5.4)', () => {
  it('percentage3: quarter sales ₱150,000 → ₱4,500', () => {
    const est = estimateTax([ordersWorth(150_000_00, inQ2)], 'percentage3', 'gross', Q2_2026);
    expect(est).toEqual({
      regime: 'percentage3',
      base: 'gross',
      quarter: Q2_2026,
      quarterSalesCentavos: 150_000_00,
      estimateCentavos: 4500_00,
    });
  });

  it('eight: YTD ₱400,000 → ₱12,000', () => {
    expect(eightPercentOnYtd(400_000_00)).toBe(12_000_00);
  });

  it('eight: YTD ₱200,000 → ₱0', () => {
    expect(eightPercentOnYtd(200_000_00)).toBe(0);
  });

  it('threshold is ₱250,000 and exactly at it is ₱0', () => {
    expect(EIGHT_PERCENT_THRESHOLD_CENTAVOS).toBe(250_000_00);
    expect(eightPercentOnYtd(250_000_00)).toBe(0);
    expect(eightPercentOnYtd(250_000_01)).toBe(0); // 0.08 centavo → 0
    expect(eightPercentOnYtd(250_000_07)).toBe(1); // 0.56 → 1
  });

  it('always carries the disclaimer text', () => {
    expect(TAX_DISCLAIMER).toBe('Estimate only. Confirm with your bookkeeper or the BIR.');
  });
});

describe('eight: YTD and quarter attribution', () => {
  // Q1 ₱200k (under threshold), Q2 ₱200k (crosses it), Q3 ₱100k.
  const orders = [ordersWorth(200_000_00, inQ1), ordersWorth(200_000_00, inQ2), ordersWorth(100_000_00, inQ3)];

  it('Q1: below threshold, nothing due', () => {
    expect(estimateTax(orders, 'eight', 'gross', { year: 2026, quarter: 1 })).toMatchObject({
      ytdSalesCentavos: 200_000_00,
      ytdEstimateCentavos: 0,
      quarterEstimateCentavos: 0,
    });
  });

  it('Q2: YTD ₱400k → ₱12,000 cumulative, all of it arising in Q2', () => {
    expect(estimateTax(orders, 'eight', 'gross', Q2_2026)).toMatchObject({
      quarterSalesCentavos: 200_000_00,
      ytdSalesCentavos: 400_000_00,
      ytdEstimateCentavos: 12_000_00,
      quarterEstimateCentavos: 12_000_00,
    });
  });

  it('Q3: YTD ₱500k → ₱20,000 cumulative, ₱8,000 for Q3', () => {
    expect(estimateTax(orders, 'eight', 'gross', { year: 2026, quarter: 3 })).toMatchObject({
      ytdEstimateCentavos: 20_000_00,
      quarterEstimateCentavos: 8000_00,
    });
  });

  it('YTD resets each calendar year', () => {
    const lastYear = ordersWorth(900_000_00, '2025-11-01T04:00:00Z');
    expect(estimateTax([lastYear, ...orders], 'eight', 'gross', { year: 2026, quarter: 1 })).toMatchObject({
      ytdSalesCentavos: 200_000_00,
    });
  });
});

describe('base, voids and boundaries', () => {
  const discounted = ordersWorth(100_000_00, inQ2, { netCentavos: 90_000_00, discountCentavos: 10_000_00 });

  it('gross base uses sales before discounts (default, conservative)', () => {
    expect(estimateTax([discounted], 'percentage3', 'gross', Q2_2026)).toMatchObject({
      base: 'gross',
      estimateCentavos: 3000_00,
    });
  });

  it('net base uses sales after discounts', () => {
    expect(estimateTax([discounted], 'percentage3', 'net', Q2_2026)).toMatchObject({
      base: 'net',
      quarterSalesCentavos: 90_000_00,
      estimateCentavos: 2700_00,
    });
  });

  it('net base also applies to the 8% option', () => {
    const big = ordersWorth(400_000_00, inQ2, { netCentavos: 350_000_00 });
    expect(estimateTax([big], 'eight', 'net', Q2_2026)).toMatchObject({ ytdEstimateCentavos: 8000_00 });
  });

  it('excludes voided orders', () => {
    const voided = ordersWorth(50_000_00, inQ2, { voided: true, voidReason: 'test' });
    expect(salesInRange([discounted, voided], { fromKey: '2026-04-01', toKey: '2026-06-30' }, 'gross')).toBe(
      100_000_00,
    );
    expect(estimateTax([voided], 'eight', 'gross', Q2_2026)).toMatchObject({ ytdSalesCentavos: 0 });
  });

  it('handles a year of high-volume sales (150k orders) without overflowing', () => {
    const one = ordersWorth(100_00, inQ2);
    const many = Array.from({ length: 150_000 }, () => one);
    expect(estimateTax(many, 'eight', 'gross', Q2_2026)).toMatchObject({ ytdSalesCentavos: 15_000_000_00 });
  });

  it('assigns orders by Manila date: 2026-03-31T16:30Z counts in Q2', () => {
    const boundary = ordersWorth(100_00, '2026-03-31T16:30:00Z');
    expect(estimateTax([boundary], 'percentage3', 'gross', Q2_2026)).toMatchObject({ quarterSalesCentavos: 100_00 });
    expect(estimateTax([boundary], 'percentage3', 'gross', { year: 2026, quarter: 1 })).toMatchObject({
      quarterSalesCentavos: 0,
    });
  });

  it('2551Q deadline is 25 days after quarter end', () => {
    expect(percentageTaxDeadline({ year: 2026, quarter: 1 })).toBe('2026-04-25');
    expect(percentageTaxDeadline({ year: 2026, quarter: 4 })).toBe('2027-01-25');
  });

  it('unset regime returns no estimate', () => {
    expect(estimateTax([discounted], 'unset', 'gross', Q2_2026)).toEqual({ regime: 'unset' });
  });
});

describe('tax across businesses (specs/v4 F5-03)', () => {
  it('[F5-03] the estimate combines both businesses and counts unpaid orders when created (Sold)', async () => {
    const { makeOrder } = await import('./testing/fixtures.ts');
    const q = { year: 2026, quarter: 2 as const };
    const orders = [
      makeOrder({ businessId: 'grumpys', createdAt: '2026-04-10T02:00:00.000Z', grossCentavos: 100_000, netCentavos: 100_000 }),
      makeOrder({ businessId: 'stall', createdAt: '2026-05-10T02:00:00.000Z', grossCentavos: 50_000, netCentavos: 50_000 }),
      { ...makeOrder({ businessId: 'grumpys', createdAt: '2026-06-10T02:00:00.000Z', grossCentavos: 30_000, netCentavos: 30_000 }), paymentStatus: 'unpaid' as const },
      makeOrder({ businessId: 'stall', createdAt: '2026-06-11T02:00:00.000Z', grossCentavos: 99_000, netCentavos: 99_000, voided: true }),
    ];
    expect(estimateTax(orders, 'percentage3', 'gross', q)).toMatchObject({ quarterSalesCentavos: 180_000, estimateCentavos: 5400 });
  });
});
