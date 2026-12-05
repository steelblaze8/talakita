# F6 — Data model, migration, sync and backup

## Requirements
- **F6-01 MUST** Schema **v4**, a new Dexie version with migrations (see design §3.1).
- **F6-02 MUST** Migration of existing products: for every product, `prices.stall = old priceCentavos`, `available.stall = true`, `available.grumpys = false`. Then run the seed (F2-03), which adds the Grumpy's items and matches existing `seed/*` products by key.
- **F6-03 MUST** Migration of existing orders: `businessId = 'stall'`, `paymentStatus = 'paid'`, `paidAt = createdAt`, `customerLabel = undefined`. Existing day closes get `businessId = 'stall'`.
- **F6-04 MUST** JSON backup `schemaVersion: 4` includes businesses, product per-business prices, payment fields and payment groups. **v1–v3 backups still import** (migrate forward in memory using the F6-02/F6-03 rules).
- **F6-05 MUST** Merge/sync rule unchanged: upsert by id, newer `updatedAt` wins. Order edits while unpaid and soft-removed items must survive sync between two contexts (FakeAdapter tests).
- **F6-06 MUST** Synced: `businesses`, products (with per-business prices), orders (with payment fields and customer label), order items, payment groups, day closes. Beneficiaries stay local-only (E9 rule).
- **F6-07 MUST** Customer labels are **not** personal ID data and are allowed to sync. The privacy note on the About screen mentions that customer names you type are stored and synced.

## Worked example (unit test)
- **Migration:** a v3 order of 13000 created 2026-11-30 → businessId `stall`, paid, paidAt 2026-11-30, counts in Sold and Collected on 2026-11-30 at Food Stall.

## Notes (Claude Code)
- **Version number.** E9 (branch `spike/dexie-cloud`) already uses Dexie/backup schema **v4** (settings split, local Senior/PWD table, phone-sync rows; D48). v4 is built on top of E9 (overview Q7, confirmed at Gate 1), so this feature ships as schema **v5**, and backups v1–v4 import. The requirement IDs keep their names.
- **"Upgrading from v3" (F2-03, F6-02)** then means any older version (v3 or the E9 v4) goes through the same rules.
- **Synced tables (E9):** `businesses` and `paymentGroups` join `SYNCED_TABLES`. The test that every table is either synced or local-only covers them. Owner-only writes (E9 roles): `businesses`. Staff may add `paymentGroups` (they collect payments).
- **Seeded rows carry the seed's date (F6-05, v4.2):** a business or product the seed creates gets `createdAt = updatedAt = SEED_TIME` (the seed file's date), not the moment the phone seeded it. Under "newer wins", a phone that joins later must not overrule the owner's earlier renames and price edits with its own untouched copies, which have the same ids.
- **Staff permissions (F6-06, v4.2):** staff may add orders, items, day closes, phone-sync rows and **payment groups**. They may update an order's void/print fields **and the unpaid-order fields** (totals, customer, payment), and an item's qty/discount/removed. Dexie Cloud can't express "only while unpaid": the app's order rules (`isAllowedOrderChange`) keep paid orders locked on every phone, and the FakeCloud enforces it in tests. Businesses and products stay owner-only.
- **Dexie Cloud:** no `Version.upgrade()` on synced tables after sync is turned on (D47). This migration runs before any phone turns sync on in production, which is still off.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F6 and §5 example 7.
- v4.1 (2026-12-04): schema v5 confirmed (Q7).
- v4.2 (2026-12-05): notes on seeded rows' timestamps and staff permissions, T12.
