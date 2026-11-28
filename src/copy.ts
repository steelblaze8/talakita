/**
 * Copy rules (HANDOFF §1 Positioning). TalaKita is a "Sales Tracker", not a
 * BIR-accredited system. These words must never appear in UI text; the only
 * allowed mention is inside SLIP_FOOTER. Enforced by tests/copy-rules.test.ts
 * and the E2E smoke test.
 */
export const APP_NAME = 'TalaKita';
export const CATEGORY_LABEL = 'Sales Tracker';
export const TAGLINE = 'Your digital listahan.';
export const SLIP_NAME = 'Order slip';
export const SLIP_FOOTER = 'This is not an official receipt/invoice.';

export const BANNED_UI_WORDS = ['POS', 'cash register', 'receipt', 'resibo', 'invoice'] as const;
