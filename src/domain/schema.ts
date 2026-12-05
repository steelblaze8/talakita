/**
 * Record schema version. Bump together with: a new Dexie version + migration
 * in src/data/db.ts, a backup migration in BACKUP_MIGRATIONS (backup.ts), and tests.
 *
 * v1 — initial (HANDOFF §4).
 * v2 — OrderItem.lineNo: position in the order, so items keep the order they were rung up.
 * v3 — HANDOFF_v2 §1: Product.optionGroups/needsPriceReview/templateKey,
 *      OrderItem.selectedOptions/displayName, new dayCloses table.
 * v4 — HANDOFF_E9 §4–5 (cloud sync spike): settings split into storeSettings
 *      (synced) + deviceSettings (local); Senior/PWD details moved out of orders
 *      into a local-only beneficiaries table; new phoneSyncs table. The backup
 *      file keeps its v3 shape (settings and beneficiaries embedded): DECISIONS D48.
 * v5 — specs/v4 (Grumpy's refactor; numbered v5 because E9 took v4, F6 notes):
 *      businesses and paymentGroups tables; Product.perBusiness/icon;
 *      Order.businessId/paymentStatus/paidAt/customerLabel/paymentGroupId/changeCentavos;
 *      OrderItem.removed; DayClose.businessId; DeviceSettings.lastBusinessId/tipsShown.
 */
export const SCHEMA_VERSION = 5;
