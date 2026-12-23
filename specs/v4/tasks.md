# v4 — Tasks (in order)

For each task:
1. Write or extend the tests for its requirement IDs (unit for domain, E2E for UI) and see them fail.
2. Implement until they pass.
3. Tick the task here and run `npm run trace -- --write` to refresh `traceability.md`.

| # | Done | Task | Covers |
|---|---|---|---|
| T0 | ☑ | Create the spec files and the `npm run trace` script. **Gate 1: owner review.** | — |
| T1 | ☑ | Schema v4 (v5 on E9, Q7) + migrations + backup import of older versions + seed loader from `seed-menu-v4.json` (idempotent) | F6-01..04, F2-03, F2-04, F7-05 |
| T2 | ☑ | Domain: catalog, pricing, display name, menu per business | F2-01, 02, 05, 07, 11 |
| T3 | ☑ | Business switcher, last-used business, cart guard, colours | F1-01..06 |
| T4 | ☑ | Order screen updates: All tab, icons, from-price, search | F2-05, 06, 10 |
| T5 | ☑ | Product editor with per-business availability/price | F2-08, 09, F1-07 |
| T6 | ☑ | Domain: payment status, markPaid, payGroup, edit rules, unpaid grouping | F4-04, 05, 07, 08, 12 |
| T7 | ☑ | Review screen, Paid sheet, Pay later + customer prompt, confirmation, slip status | F3-01..09 |
| T8 | ☑ | Unpaid tab: list, filters, mark paid, pay all, edit mode, void, change customer | F4-01..10, (F4-11) |
| T9 | ☑ | **Gate 2: owner real-phone check** of T7–T8 | — |
| T10 | ☑ | Domain + UI: Sold/Collected/Unpaid reports, combined tax, per-business close | F5-01..06 |
| T11 | ☑ | CSV changes + Unpaid CSV | F5-07..09 |
| T12 | ☑ | Sync: new tables/fields through the adapter, FakeAdapter two-context tests | F6-05..07 |
| T13 | ☑ | Simplification: remove templates/onboarding, hide multi-device UI, first-launch tips | F7-01..06 |
| T14 | ◐ | Regression: full suite green (both projects), `npm run trace` green and added to CI, deploy (after owner approval to merge, Q7), update DECISIONS. **Done except the merge and deploy, which wait for the owner (D70).** | all |

## F8 — Bluetooth order slip printing

| # | Done | Task | Covers |
|---|---|---|---|
| T8.0 | ☑ | Hardware spike: dev-only `/#/dev/printer` page, findings in DECISIONS (D73). BLE works on `0x18F0`/`0x2AF1`, 100-byte writes, ASCII only (ñ → n), no `getDevices()`. | — |
| T8.1 | ☑ | Spec files and traceability | — |
| T8.2 | ☑ | Domain `renderSlipText` + character fallback + ESC/POS encoder + chunking, unit tests | F8-13..17 |
| T8.3 | ☑ | PrinterAdapter, WebBluetoothPrinter, FakePrinter, Settings → Printer (removes the T8.0 page) | F8-01..04 |
| T8.4 | ☑ | Print buttons, Off/Ask/Always, paid-slip offer (F8-07 withdrawn: no REPRINT line) | F8-05, 06, 08 |
| T8.5 | ☑ | Queue, local print status, void removes from the queue (D77); slip logo in place of the name (owner, D78) | F8-09..12, F8-20 |
| T8.6 | ☑ | E2E with FakePrinter, manual checklist `docs/F8_manual_test.md` (D79) | F8-18, 19 |
| T8.7 | ☑ | Regression, trace check, deploy (owner approved 2026-12-09; merging the PR deploys) | all |

## F9 — Late entries

| # | Done | Task | Covers |
|---|---|---|---|
| T9.0 | ☑ | Spec files. **Gate 1: owner review** (open questions answered 2026-12-10). | — |
| T9.1 | ☑ | Domain: `checkSaleTime`, `createOrder` with a sale time and `enteredAt`, edit rules lock both, `lateSinceClose`, quarter note; backup check for `enteredAt` | F9-02..04, 06, 09, 13, 14 |
| T9.2 | ☑ | Review: Sale time row and sheet, banner, Back to now; closed-day warning and Close again | F9-01, 05, 08, 09 |
| T9.3 | ☑ | Late entry tag in History and slip view, Reports line, `entered_at` CSV column; sync two-context test | F9-07, 10..12, 14 |
| T9.4 | ☑ | Regression, trace check, DECISIONS, CLAUDE.md note on the unindexed-field exception; PR | all |

## F10–F15 — Improvements (owner request, 2026-12-23)

| # | Done | Task | Covers |
|---|---|---|---|
| T10.1 | ☑ | Payment methods: domain, sheet, close, reports, slip, CSV, backup | F10-01..09 |
| T10.2 | ☑ | Notes on items and orders | F11-01..07 |
| T10.3 | ☑ | Best sellers, periods, comparison, chart | F12-01..07 |
| T10.4 | ☑ | Search and filters in History and Products | F13-01..04 |
| T10.5 | ☑ | Look and feel, black for Grumpy's | F14-01..09 |
| T10.6 | ☑ | Built-in menu tool; the products wait for the owner's menu file | F15-01, 02 |
| T10.7 | ☑ | Regression, trace check, DECISIONS; PR | all |

**Backlog (owner, 2026-12-23):** hard-code the products added by hand in the app. The tool is ready (T10.6). It needs a menu file from the phone that has them (Products → Share menu), then `npm run menu:builtin -- <file>`.

## Notes (Claude Code)
- **Real-phone checks:** T9 (Gate 2) runs on the same kind of temporary HTTPS preview as the E9 phone test (a local build + tunnel), so it never touches the live site. Gate 2 uses the normal build (sync off): it checks T7–T8, which don't need sync, and the tunnel address then needs no Dexie Cloud whitelisting.
- **Deploying (T14)** means merging to `main`, which also brings E9 (sync off in the normal build). It needs the owner's explicit approval.
- **Sequencing so every task ends green** (v4.1):
  - **T1** adds the per-business prices, and keeps the old single `priceCentavos` as a temporary mirror (the price at the product's first available business), so today's editor, cart and order screen keep working. **T5** removes the mirror once the editor is per-business.
  - **Seeding:** T1 runs the seed in the upgrade of existing phones and ships `seedMenus()`, tested at data level for F2-03 and F2-04. On a fresh install, **T3** seeds the two businesses and **T13** seeds the products at first launch, together with removing onboarding; running it earlier would clash with onboarding's starter-menu step. The first-launch E2E test for F2-03 lands in T13.
  - **v4.2 (owner request before Gate 2):** first-launch product seeding moves forward from T13. A fresh phone gets both menus **when setup finishes, and right after "Restore from a backup"**, with no download or import. It doesn't seed when the database is created: a restored older backup's stall products have other ids, and the seed loader only avoids duplicates by `templateKey`. Setup's starter-menu/products step is removed now, since the menus are already there. The rest of F7-01 (no setup screens at all) and F7-02 stay in T13. The F2-03 first-launch E2E test lands with this change.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §4. T0 ticked when the specs and trace script landed; T14 also adds trace to CI.
- v4.1 (2026-12-04): sequencing note (temporary price mirror until T5; first-launch seeding in T3/T13).
- v4.2 (2026-12-05): first-launch product seeding moved forward (owner request); Gate 2 on the normal build.
- v4.3 (2026-12-09): F8 printing tasks (T8.0–T8.7). The spec landed with the spike, so `npm run trace` lists the F8 MUSTs as missing until T8.2–T8.6 add their tests.
- v4.4 (2026-12-09): T8.0, T8.2 and T8.3 done. No PAID and no REPRINT line on printed slips; F8-07 withdrawn (owner).
- v4.5 (2026-12-09): T8.4 done (D76).
- v4.6 (2026-12-09): T8.5 done (D77), with the slip logo F8-20 added to it (owner, D78).
- v4.7 (2026-12-09): T8.6 done (D79). Every F8 MUST has a test; the real-printer checklist waits for the owner.
- v4.8 (2026-12-09): the slip logo is synced with the business; footer centred; logo about 28mm (D80).
- v4.9 (2026-12-09): T8.7: logo size 28mm confirmed by the owner; full regression; PR to main.
- v4.10 (2026-12-10): F9 late entries tasks (T9.0–T9.4). T9.0 done: owner answered the open questions (14 days, back to Now after each save).
- v4.11 (2026-12-10): T9.1 done: `checkSaleTime`, sale-time helpers, `createOrder` with `saleTime`/`enteredAt`, `lateSinceClose`, quarter note, backup check (`src/domain/lateEntry.ts`).
- v4.12 (2026-12-10): T9.2 done: Sale time row and sheet on Review, "Recording for …" banner with Back to now, closed-day warning (paid late entries only) and Close again; Reports show "Closed before N late sales".
- v4.13 (2026-12-10): T9.3 done: Late entry tag in History and under the slip view ("Entered Dec 10, 9:14 AM"), "Includes N late entries" in Reports, `entered_at` in the orders CSV, two-phone sync test. Trace 88/88.
- v4.14 (2026-12-10): T9.4 done: full regression (unit 1099, E2E 271 on Pixel 7 + iPhone 14), trace 88/88, DECISIONS D81, CLAUDE.md note on the unindexed-field exception; PR to main.
- v4.15 (2026-12-23): F10–F15 improvement tasks. The owner chose the list and asked to build it, so there was no separate Gate 1; the specs are reviewed with the PR.
- v4.16 (2026-12-23): T10.1–T10.7 done. Unit 1178, trace 125/125, E2E 159 on Pixel 7 (installed Chrome). The iPhone project was not run locally (WebKit not installed): the PR runs its `@smoke` tests, main runs all. The products added by hand wait for the owner's menu file (F15).
- v4.17 (2026-12-23): hard-coding the products added by hand moved to the backlog (owner).
