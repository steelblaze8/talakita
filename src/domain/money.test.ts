import { describe, expect, it } from 'vitest';
import {
  MoneyError,
  applyRate,
  assertCentavos,
  centavosToDisplay,
  centavosToPlain,
  multiplyCentavos,
  parsePesos,
  pesosToCentavos,
  rateToBasisPoints,
  sumCentavos,
} from './money.ts';

describe('pesosToCentavos', () => {
  it.each([
    [0, 0],
    [1, 100],
    [120, 12_000],
    [10.03, 1003],
    [0.1, 10],
    [0.29, 29], // 0.29 * 100 = 28.999999999999996 in floating point
    [1234.5, 123_450],
  ])('%s pesos → %s centavos', (pesos, centavos) => {
    expect(pesosToCentavos(pesos)).toBe(centavos);
  });

  it('rejects more than 2 decimals and non-finite values', () => {
    expect(() => pesosToCentavos(1.005)).toThrow(MoneyError);
    expect(() => pesosToCentavos(Number.NaN)).toThrow(MoneyError);
    expect(() => pesosToCentavos(Number.POSITIVE_INFINITY)).toThrow(MoneyError);
  });
});

describe('parsePesos (user input)', () => {
  it.each([
    ['120', 12_000],
    ['120.5', 12_050],
    ['120.50', 12_050],
    ['10.03', 1003],
    ['0.29', 29],
    ['1,234.50', 123_450],
    ['₱35', 3500],
    ['₱ 35.00', 3500],
    ['  7  ', 700],
    ['5.', 500],
    ['0', 0],
  ])('"%s" → %s', (input, expected) => {
    expect(parsePesos(input)).toBe(expected);
  });

  it.each(['', '   ', 'abc', '-5', '1.234', '.5', '1e3', '12,34.5.6', '₱', '99999999999999999'])(
    'rejects "%s"',
    (input) => {
      expect(parsePesos(input)).toBeNull();
    },
  );
});

describe('centavosToDisplay', () => {
  it.each([
    [0, '₱0.00'],
    [5, '₱0.05'],
    [12_000, '₱120.00'],
    [123_450, '₱1,234.50'],
    [100_000_000, '₱1,000,000.00'],
    [-500, '-₱5.00'],
  ])('%s → %s', (c, s) => {
    expect(centavosToDisplay(c)).toBe(s);
  });

  it('rejects fractional centavos', () => {
    expect(() => centavosToDisplay(1.5)).toThrow(MoneyError);
  });
});

describe('centavosToPlain', () => {
  it.each([
    [12_000, '120.00'],
    [123_450, '1234.50'],
    [7, '0.07'],
    [-201, '-2.01'],
  ])('%s → %s', (c, s) => {
    expect(centavosToPlain(c)).toBe(s);
  });
});

describe('safe arithmetic', () => {
  it('adds integers and rejects non-integers', () => {
    expect(sumCentavos([])).toBe(0);
    expect(sumCentavos([100, 250, 5])).toBe(355);
    expect(() => sumCentavos([100, 0.5])).toThrow(MoneyError);
  });

  it('rejects sums beyond safe integer range', () => {
    expect(() => sumCentavos([Number.MAX_SAFE_INTEGER, 1])).toThrow(MoneyError);
  });

  it('sums very long lists without hitting the argument limit', () => {
    const amounts = Array.from({ length: 200_000 }, () => 12_000);
    expect(sumCentavos(amounts)).toBe(2_400_000_000);
  });

  it('multiplies by whole quantities only', () => {
    expect(multiplyCentavos(3500, 2)).toBe(7000);
    expect(multiplyCentavos(3500, 0)).toBe(0);
    expect(() => multiplyCentavos(3500, 1.5)).toThrow(MoneyError);
    expect(() => multiplyCentavos(3500, -1)).toThrow(MoneyError);
    expect(() => multiplyCentavos(35.5, 2)).toThrow(MoneyError);
  });

  it('assertCentavos names the field in the error', () => {
    expect(assertCentavos(5)).toBe(5);
    expect(() => assertCentavos(Number.NaN, 'cash')).toThrow(/cash/);
  });
});

describe('applyRate (half up, integer math)', () => {
  it('converts rates to basis points', () => {
    expect(rateToBasisPoints(0.2)).toBe(2000);
    expect(rateToBasisPoints(0.03)).toBe(300);
    expect(() => rateToBasisPoints(-0.1)).toThrow(MoneyError);
    expect(() => rateToBasisPoints(0.123456)).toThrow(MoneyError);
    expect(() => rateToBasisPoints(Number.NaN)).toThrow(MoneyError);
  });

  it.each([
    [1003, 0.2, 201], // 200.6 → 201
    [1002, 0.2, 200], // 200.4 → 200
    [50, 0.03, 2], // 1.5 → 2 (half up)
    [150, 0.03, 5], // 4.5 → 5 (banker's would give 4)
    [250, 0.03, 8], // 7.5 → 8 (banker's would give 8)
    [49, 0.03, 1], // 1.47 → 1
    [0, 0.2, 0],
    [15_000_000, 0.03, 450_000],
  ])('%s × %s → %s', (amount, rate, expected) => {
    expect(applyRate(amount, rate)).toBe(expected);
  });

  it('rejects negative amounts', () => {
    expect(() => applyRate(-100, 0.2)).toThrow(MoneyError);
  });
});
