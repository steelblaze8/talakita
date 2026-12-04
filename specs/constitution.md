# TalaKita — Constitution

These rules hold for every feature. A spec or task that would break one must change this file first, with a changelog line.

1. **Offline-first:** every action works without internet. Saving never waits for sync.
2. **Simplicity:** a typical paid order takes ≤ 4 taps from an empty cart; a pay-later order ≤ 5, including the customer name. No setup screens before the first sale.
3. **Money is integer centavos;** pesos only at UI and export edges.
4. **Records are trustworthy:** unpaid orders may be edited, **paid orders are locked**, and any order can be voided only with a reason. Nothing is ever hard-deleted.
5. **Business is always explicit:** every order belongs to exactly one business, and the current business is always visible.
6. **Domain logic is pure and tested** in `src/domain`. Data access goes through `src/data`. Sync goes only through `src/sync`.
7. **Tests follow the E7 rules:** locators in page objects, assertions in specs, fixtures, tags, no sleeps.
8. **Positioning unchanged:** a "Sales Tracker", not a POS. Slips say "This is not an official receipt/invoice."
9. **Brand values only from `src/config/brand.ts`** (E8).

**Requirement keywords:**
- **MUST**: required, and has a test whose title starts with its ID, checked by `npm run trace`.
- **SHOULD**: do it unless there's a good reason not to; note it if skipped.
- **MAY**: optional.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §1. Rule 4 replaces the earlier "orders are append-only" rule (CLAUDE.md) for unpaid orders. CLAUDE.md is updated when T6 lands.
