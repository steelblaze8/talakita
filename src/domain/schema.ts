/**
 * Record schema version. Bump together with: a new Dexie version + migration
 * in src/data/db.ts, a backup migration in BACKUP_MIGRATIONS (backup.ts), and tests.
 *
 * v1 — initial (HANDOFF §4).
 * v2 — OrderItem.lineNo: position in the order, so items keep the order they were rung up.
 */
export const SCHEMA_VERSION = 2;
