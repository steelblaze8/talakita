# TalaKita — conventions

Offline-first, mobile-first PWA: Sales Tracker for small PH food sellers. Full spec: `docs/HANDOFF.md`; enhancements (options, starter menus, day close): `docs/HANDOFF_v2.md`. Decisions: `docs/DECISIONS.md`.

## Rules
- TypeScript strict; no `any` in `src/domain` (ESLint enforces).
- Money = integer centavos. Convert to/from pesos only at UI and export edges.
- All business rules live in `src/domain` as pure functions with Vitest tests. No React/Dexie imports there (ESLint enforces).
- Dexie access only through the `src/data/` repository layer (ESLint enforces).
- Orders are append-only: after save only void fields and `printStatus` change, each bumps `updatedAt`. Never hard-delete orders, items or products.
- Timestamps stored as ISO UTC; day/quarter grouping in `Asia/Manila`.
- Every schema change = new Dexie version + migration + backup-import migration + test.
- Record any "[Claude Code: choose]" decision in `docs/DECISIONS.md`.

## Copy rules (legal)
- Category label "Sales Tracker". Never use "POS", "cash register", "receipt", "resibo" or "invoice" in UI.
- The shareable summary is an "Order slip"; it always shows `SLIP_FOOTER` ("This is not an official receipt/invoice.").
- UI copy constants live in `src/copy.ts`; `tests/copy-rules.test.ts` scans `src/` for banned words.

## Commands
- `npm run dev` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run test:coverage` (domain ≥ 90%)
- `npm run e2e` (builds + previews on :4173; Pixel 5 + iPhone 13 projects)
- CI is GitHub Actions (`.github/workflows/ci.yml`), deploying to GitHub Pages. Keep the Playwright container tag there equal to the installed `@playwright/test` version.

## Workflow
- Build in the milestone order of HANDOFF §12 (MVP, done) then HANDOFF_v2 §5; pause and summarize for the owner after each milestone.
