/**
 * Late entries (specs/v4 F9): a sale recorded after the day it happened.
 * The sale time goes in `createdAt`, so every report groups it on the right
 * day; `enteredAt` keeps when it was really saved (constitution rule 4).
 */
import { LATE_ENTRY_MAX_DAYS } from './constants.ts';
import { addDays, isInRange, manilaDateKey, manilaDayStartUtc, manilaQuarter, quarterLabel, type DayRange } from './time.ts';
import type { Order } from './types.ts';

/** Default time when a past day is picked (F9-01, owner): 12:00 PM. */
export const LATE_ENTRY_DEFAULT_TIME = '12:00';

export type SaleTimeCheck =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'future' | 'tooOld'; message: string };

/** The earliest Manila day a sale time may fall on: today − 14 days. */
export function earliestSaleDay(now: string | Date): string {
  return addDays(manilaDateKey(now), -LATE_ENTRY_MAX_DAYS);
}

/**
 * F9-02: a sale time can't be in the future or more than 14 Manila days
 * before today. Today with an earlier time is fine.
 */
export function checkSaleTime(saleTime: string, now: string | Date): SaleTimeCheck {
  const t = Date.parse(saleTime);
  if (Number.isNaN(t)) return { ok: false, reason: 'invalid', message: 'Choose a valid sale time' };
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime();
  if (t > nowMs) return { ok: false, reason: 'future', message: 'Sale time can’t be in the future' };
  if (t < Date.parse(manilaDayStartUtc(earliestSaleDay(now)))) {
    return { ok: false, reason: 'tooOld', message: `Sale time can’t be more than ${LATE_ENTRY_MAX_DAYS} days ago` };
  }
  return { ok: true };
}

/** The days the sheet offers, today first, then the 14 before it (F9-01). */
export function saleDayKeys(now: string | Date): string[] {
  const today = manilaDateKey(now);
  return Array.from({ length: LATE_ENTRY_MAX_DAYS + 1 }, (_, i) => addDays(today, -i));
}

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** UTC instant of a Manila day key and 'HH:mm' time: ('2026-12-09', '18:30') → '2026-12-09T10:30:00.000Z'. */
export function saleTimeOn(dateKey: string, time: string): string {
  const m = HH_MM.exec(time);
  if (!m) throw new RangeError(`invalid time: ${time}`);
  const start = Date.parse(manilaDayStartUtc(dateKey));
  if (Number.isNaN(start)) throw new RangeError(`invalid day: ${dateKey}`);
  return new Date(start + (Number(m[1]) * 60 + Number(m[2])) * 60_000).toISOString();
}

/** Time field default (F9-01): the current Manila time for today, 12:00 PM for a past day. */
export function defaultSaleTime(dateKey: string, now: string | Date): string {
  if (dateKey !== manilaDateKey(now)) return saleTimeOn(dateKey, LATE_ENTRY_DEFAULT_TIME);
  const d = typeof now === 'string' ? new Date(now) : now;
  return new Date(Math.floor(d.getTime() / 60_000) * 60_000).toISOString();
}

/** F9 definition: a late entry is any order with `enteredAt` set. */
export const isLateEntry = (o: Pick<Order, 'enteredAt'>): boolean => o.enteredAt !== undefined;

/**
 * F9-13: "This sale counts in Q4 2026" when the sale time falls in an earlier
 * Manila quarter than now (it changes that quarter's tax estimate), else undefined.
 */
export function saleQuarterNote(saleTime: string, now: string | Date): string | undefined {
  const sale = manilaQuarter(saleTime);
  const current = manilaQuarter(now);
  const earlier = sale.year < current.year || (sale.year === current.year && sale.quarter < current.quarter);
  return earlier ? `This sale counts in ${quarterLabel(sale)}` : undefined;
}

/**
 * F9-11: the non-voided late entries sold in a period (by sale time), for
 * one business or all. Reports say "Includes 2 late entries".
 */
export function lateEntryCount(
  orders: readonly Pick<Order, 'createdAt' | 'voided' | 'businessId' | 'enteredAt'>[],
  range: DayRange,
  businessId?: string,
): number {
  return orders.filter(
    (o) => isLateEntry(o) && !o.voided && (businessId === undefined || o.businessId === businessId) && isInRange(manilaDateKey(o.createdAt), range),
  ).length;
}

/** "Includes 1 late entry" · "Includes 2 late entries". */
export const lateEntriesText = (n: number): string => `Includes ${n} late ${n === 1 ? 'entry' : 'entries'}`;
