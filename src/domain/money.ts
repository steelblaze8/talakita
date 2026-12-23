/**
 * Money helpers (HANDOFF §5.1). All amounts are integer centavos. Pesos only
 * exist at the edges: user input (parsePesos) and display/export.
 */

export class MoneyError extends Error {
  override name = 'MoneyError';
}

/** Throws unless `value` is a safe integer number of centavos. */
export function assertCentavos(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be an integer number of centavos, got ${value}`);
  }
  return value;
}

/**
 * Sum of centavo amounts. Throws on any non-integer input. Takes an iterable,
 * not rest arguments: spreading a year of orders into a call overflows the
 * engine's argument limit (~65k in JavaScriptCore).
 */
export function sumCentavos(amounts: Iterable<number>): number {
  let total = 0;
  for (const a of amounts) total += assertCentavos(a);
  return assertCentavos(total, 'sum');
}

/** Unit price × quantity. Quantity must be a non-negative integer. */
export function multiplyCentavos(unitCentavos: number, qty: number): number {
  assertCentavos(unitCentavos, 'unit price');
  if (!Number.isSafeInteger(qty) || qty < 0) {
    throw new MoneyError(`quantity must be a non-negative integer, got ${qty}`);
  }
  return assertCentavos(unitCentavos * qty, 'product');
}

/** Converts a fraction (0.2) to integer basis points (2000). */
export function rateToBasisPoints(rate: number): number {
  const bps = Math.round(rate * 10_000);
  if (!Number.isFinite(rate) || rate < 0 || Math.abs(bps - rate * 10_000) > 1e-6) {
    throw new MoneyError(`rate must be a non-negative fraction with ≤ 4 decimals, got ${rate}`);
  }
  return bps;
}

/**
 * amount × rate, rounded half up to the nearest centavo, in pure integer math
 * (no floating point, no banker's rounding). Amount must be ≥ 0.
 */
export function applyRate(amountCentavos: number, rate: number): number {
  assertCentavos(amountCentavos);
  if (amountCentavos < 0) throw new MoneyError('applyRate expects a non-negative amount');
  const scaled = amountCentavos * rateToBasisPoints(rate); // exact while < 2^53
  return assertCentavos(Math.floor((scaled + 5_000) / 10_000), 'rate result');
}

/** Whole or fractional pesos as a number (e.g. 10.03) → centavos (1003). */
export function pesosToCentavos(pesos: number): number {
  if (!Number.isFinite(pesos)) throw new MoneyError(`not a number: ${pesos}`);
  const centavos = Math.round(pesos * 100);
  if (Math.abs(centavos - pesos * 100) > 1e-6) {
    throw new MoneyError(`more than 2 decimal places: ${pesos}`);
  }
  return assertCentavos(centavos);
}

const PESO_INPUT = /^(\d+)(?:\.(\d{0,2}))?$/;

/**
 * Parses what a user typed into a price field: "120", "120.5", "1,234.50",
 * "₱ 35". Returns centavos, or null if empty, negative, non-numeric or with
 * more than 2 decimals. Uses string math, never floats.
 */
export function parsePesos(input: string): number | null {
  const cleaned = input.trim().replace(/^₱\s*/, '').replace(/,/g, '');
  const match = PESO_INPUT.exec(cleaned);
  if (!match) return null;
  const whole = match[1] ?? '0';
  const frac = (match[2] ?? '').padEnd(2, '0');
  const centavos = Number(whole) * 100 + Number(frac);
  return Number.isSafeInteger(centavos) ? centavos : null;
}

function splitCentavos(centavos: number): { sign: string; whole: string; frac: string } {
  assertCentavos(centavos);
  const abs = Math.abs(centavos);
  return {
    sign: centavos < 0 ? '-' : '',
    whole: String(Math.floor(abs / 100)),
    frac: String(abs % 100).padStart(2, '0'),
  };
}

/** 123450 → "₱1,234.50"; -500 → "-₱5.00". */
export function centavosToDisplay(centavos: number): string {
  const { sign, whole, frac } = splitCentavos(centavos);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}₱${grouped}.${frac}`;
}

/** 12000 → "120.00" (no symbol, no grouping) for CSV and number inputs. */
export function centavosToPlain(centavos: number): string {
  const { sign, whole, frac } = splitCentavos(centavos);
  return `${sign}${whole}.${frac}`;
}

/** 10900 → "₱109", 3550 → "₱35.50": product tiles only (specs/v4 F14-07). Totals use centavosToDisplay. */
export const centavosToShort = (centavos: number): string => centavosToDisplay(centavos).replace(/\.00$/, '');
