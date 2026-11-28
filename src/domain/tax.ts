/**
 * Quarterly business tax ESTIMATE (HANDOFF §5.4). Never presented as a final
 * figure: the UI must always show TAX_DISCLAIMER.
 */
import {
  EIGHT_PERCENT_RATE,
  EIGHT_PERCENT_THRESHOLD_CENTAVOS,
  PERCENTAGE_TAX_FILING_DAYS,
  PERCENTAGE_TAX_RATE,
} from './constants.ts';
import { addCentavos, applyRate } from './money.ts';
import {
  addDays,
  isInRange,
  manilaDateKey,
  previousQuarter,
  quarterDayRange,
  yearToDateRange,
  type DayRange,
  type QuarterRef,
} from './time.ts';
import type { Order, TaxBase, TaxRegime } from './types.ts';

export const TAX_DISCLAIMER = 'Estimate only. Confirm with your bookkeeper or the BIR.';

export type TaxOrder = Pick<Order, 'createdAt' | 'grossCentavos' | 'netCentavos' | 'voided'>;

export type TaxEstimate =
  | { regime: 'unset' }
  | {
      regime: 'percentage3';
      base: TaxBase;
      quarter: QuarterRef;
      quarterSalesCentavos: number;
      estimateCentavos: number;
    }
  | {
      regime: 'eight';
      base: TaxBase;
      quarter: QuarterRef;
      quarterSalesCentavos: number;
      ytdSalesCentavos: number;
      /** 8% of YTD sales above ₱250,000, through the end of this quarter. */
      ytdEstimateCentavos: number;
      /** The part of the YTD estimate that arises in this quarter. */
      quarterEstimateCentavos: number;
    };

/** Sales in a Manila day range on the chosen base, excluding voided orders. */
export function salesInRange(orders: readonly TaxOrder[], range: DayRange, base: TaxBase): number {
  return addCentavos(
    ...orders
      .filter((o) => !o.voided && isInRange(manilaDateKey(o.createdAt), range))
      .map((o) => (base === 'gross' ? o.grossCentavos : o.netCentavos)),
  );
}

/** 2551Q is due within 25 days after the quarter ends (e.g. Q1 → Apr 25). */
export function percentageTaxDeadline(quarter: QuarterRef): string {
  return addDays(quarterDayRange(quarter).toKey, PERCENTAGE_TAX_FILING_DAYS);
}

/** 8% of (ytd − ₱250,000), never below zero. */
export function eightPercentOnYtd(ytdSalesCentavos: number): number {
  return applyRate(Math.max(0, ytdSalesCentavos - EIGHT_PERCENT_THRESHOLD_CENTAVOS), EIGHT_PERCENT_RATE);
}

export function estimateTax(
  orders: readonly TaxOrder[],
  regime: TaxRegime,
  base: TaxBase,
  quarter: QuarterRef,
): TaxEstimate {
  if (regime === 'unset') return { regime };
  const quarterSalesCentavos = salesInRange(orders, quarterDayRange(quarter), base);

  if (regime === 'percentage3') {
    return {
      regime,
      base,
      quarter,
      quarterSalesCentavos,
      estimateCentavos: applyRate(quarterSalesCentavos, PERCENTAGE_TAX_RATE),
    };
  }

  const ytdSalesCentavos = salesInRange(orders, yearToDateRange(quarter), base);
  const ytdEstimateCentavos = eightPercentOnYtd(ytdSalesCentavos);
  const prior = previousQuarter(quarter);
  const priorYtdEstimate =
    quarter.quarter === 1 ? 0 : eightPercentOnYtd(salesInRange(orders, yearToDateRange(prior), base));
  return {
    regime,
    base,
    quarter,
    quarterSalesCentavos,
    ytdSalesCentavos,
    ytdEstimateCentavos,
    quarterEstimateCentavos: ytdEstimateCentavos - priorYtdEstimate,
  };
}
