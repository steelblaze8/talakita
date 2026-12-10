/**
 * Every rate and threshold the app uses, in one place (HANDOFF §5.2, §5.4).
 * Rates are fractions; the engine converts them to basis points internally so
 * all arithmetic stays in integers.
 */

/** Senior Citizen / PWD discount for a non-VAT seller: straight 20% off marked items. */
export const SENIOR_PWD_RATE = 0.2;

/** Percentage tax (BIR Form 2551Q): 3% of the quarter's sales. */
export const PERCENTAGE_TAX_RATE = 0.03;

/** 8% income tax option: 8% of year-to-date sales above the threshold. */
export const EIGHT_PERCENT_RATE = 0.08;

/** ₱250,000.00 — the 8% option applies only to sales above this, per year. */
export const EIGHT_PERCENT_THRESHOLD_CENTAVOS = 250_000_00;

/** Days of the quarter-end filing window for 2551Q (shown as guidance only). */
export const PERCENTAGE_TAX_FILING_DAYS = 25;

/** Show the backup reminder when the last backup is older than this. */
export const BACKUP_REMINDER_DAYS = 7;
/**
 * With cloud sync on, the sales are also in the cloud, so the file backup is a
 * second copy [Claude Code: choose, HANDOFF_E9 §7]: monthly (DECISIONS D51).
 */
export const BACKUP_REMINDER_DAYS_SYNCED = 30;

/** Philippine time. No DST since 1978, so UTC+8 year-round. */
export const MANILA_TIME_ZONE = 'Asia/Manila';
export const MANILA_UTC_OFFSET_HOURS = 8;

/** A late entry's sale time may be at most this many Manila days before today (specs/v4 F9-02, owner). */
export const LATE_ENTRY_MAX_DAYS = 14;
