# TalaKita — conventions

Offline-first, mobile-first PWA: Sales Tracker for small PH food sellers. Full spec: `docs/HANDOFF.md`; enhancements (options, starter menus, day close): `docs/HANDOFF_v2.md`; E2E architecture, Repeat-last stepper, branding: `docs/HANDOFF_v3.md`. Decisions: `docs/DECISIONS.md`.

## Rules
- TypeScript strict; no `any` in `src/domain` (ESLint enforces).
- Money = integer centavos. Convert to/from pesos only at UI and export edges.
- All business rules live in `src/domain` as pure functions with Vitest tests. No React/Dexie imports there (ESLint enforces).
- Dexie access only through the `src/data/` repository layer (ESLint enforces).
- Paid orders are append-only: after payment only void fields and `printStatus` change. Unpaid orders (specs/v4 F4) may also change items, totals, customer and payment fields; removed items are soft-removed (`removed: true`); an order never moves business, keeps `createdAt`, and never goes from paid back to unpaid. Every change bumps `updatedAt`. Rules: `isAllowedOrderChange` / `isAllowedItemChange` in `src/domain/order.ts`. Never hard-delete orders, items or products.
- Timestamps stored as ISO UTC; day/quarter grouping in `Asia/Manila`.
- Every schema change = new Dexie version + migration + backup-import migration + test. Exception (D80, D81): a new **optional, unindexed** field on a synced table (`Business.slipLogo`, `Order.enteredAt`) gets no Dexie version, since no stored data changes and bumping a synced table is advised against (D47); the backup import still checks it and a test covers an older backup without it.
- Record any "[Claude Code: choose]" decision in `docs/DECISIONS.md`.

## Copy rules (legal)
- Category label "Sales Tracker". Never use "POS", "cash register", "receipt", "resibo" or "invoice" in UI.
- The shareable summary is an "Order slip"; it always shows `SLIP_FOOTER` ("This is not an official receipt/invoice.").
- UI copy constants live in `src/copy.ts`; `tests/copy-rules.test.ts` scans `src/` for banned words.

## Branding (HANDOFF_v3 §3)
- App name, tagline, developer, © holder/start year and contact live only in `src/config/brand.ts` (`BRAND`). The manifest and `index.html` meta/title are generated from it in `vite.config.ts`. Never write the developer name or contact email anywhere else in `src/`, `public/`, `index.html` or `vite.config.ts`; `tests/brand-guard.test.ts` fails if you do. E2E specs import `BRAND` for expected text.
- ™ only on the About wordmark (there's no first-run screen since specs/v4 F7-01); never ®.

## E2E tests (HANDOFF_v3 §1, applies to every E2E test)
- Layout: `e2e/pages/` (one class per screen) · `e2e/components/` (shared UI) · `e2e/fixtures/` (`test.extend`) · `e2e/data/` (builders) · `e2e/utils/` (IndexedDB seed, files, Manila dates, devices) · `e2e/specs/<feature>/*.spec.ts`.
- Locators live only in page/component objects, as `readonly` `Locator` properties or small locator methods (`productTile(name)`). Specs never call `page.locator()`, `getBy*()` or `$()`.
- Assertions live only in specs. Page/component objects expose actions (verbs: `tapProduct`, `save`, `voidOrder(reason)`) and getters returning `Locator`s or plain values (nouns: `amountDue`, `line(name)`); they never call `expect`.
- Locator priority: `getByRole` + accessible name → `getByLabel`/`getByPlaceholder`/`getByText` → `getByTestId` only where nothing stable and accessible exists. No CSS/XPath tied to styling or DOM structure; add an accessible name or `data-testid` to the app instead.
- Web-first assertions only. No `waitForTimeout`, fixed sleeps or polling loops.
- Specs import `test`/`expect` from `e2e/fixtures` only. Fixtures give page objects and preconditions: `onboardedApp`, `seededMenu`, `seedApp({ menu, orders, settings })`, `withOrders(n)`, `phoneA`/`phoneB`, `manilaClock(date)`.
- Data comes from builders (`aProduct()`, `anOptionGroup()`, `anOrder()`…). Seed state via IndexedDB util or the app's import; only the spec that tests a flow clicks through it.
- Each test is isolated (fresh context + storage), parallel-safe, order-independent.
- Tag every test with exactly one of `@smoke` (3-tap sale, options, Senior/PWD, void, backup → restore, two-phone merge, offline sale, day close) or `@regression`; the fixtures fail untagged tests. PRs run `@smoke`; main runs everything.
- Spec titles describe behaviour ("voided order is excluded from daily totals").
- ESLint enforces the boundaries (`eslint-plugin-playwright` + restricted syntax/imports).

## Commands
- `npm run dev` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run test:coverage` (domain ≥ 90%)
- `npm run e2e` (builds + previews on :4173; Pixel 7 + iPhone 14 projects) · `npx playwright test --grep @smoke`
- `npm run menu:builtin -- <file>` hard-codes products added in the app (F15), from a Products → Share menu file.
- `npm run trace` (every specs/v4 MUST has a test titled `[Fn-nn] …`; CI runs it) · `npm run trace -- --write` refreshes `specs/v4/traceability.md`
- Cloud sync spike (branch `spike/dexie-cloud`, HANDOFF_E9): `npm run e2e:live` (real Dexie Cloud, demo users; never CI) · `npm run spike:build` + `npm run spike:serve` (sync-on build on :4174 for the phone preview). Secrets/URLs stay in git-ignored `dexie-cloud.key`, `dexie-cloud.json`, `.env.*.local`.
- CI is GitHub Actions (`.github/workflows/ci.yml`), deploying to GitHub Pages. Keep the Playwright container tag there equal to the installed `@playwright/test` version. The live build includes cloud sync when the repository variables `VITE_SYNC_ENABLED=true` and `VITE_DEXIE_CLOUD_URL` are set (D71); E2E always builds sync-off.

## Workflow
- Build in the milestone order of HANDOFF §12 (MVP, done), HANDOFF_v2 §5 (done), then HANDOFF_v3 §4; pause and summarize for the owner after each milestone.
- **Run spec tasks continuously.** Once a feature's spec has passed Gate 1, work through its tasks in `specs/v4/tasks.md` (e.g. T9.2 → T9.3 → T9.4) without stopping between them. After each task: tests green, tick it, `npm run trace -- --write`, commit on the feature branch, then start the next task. At the end, push the branch and open the PR (never merge).
- **Stop only when the owner is needed:** a task marked **Gate** (spec review, real-phone check); merging or deploying; a choice the spec leaves open that changes what the owner sees or that conflicts with the spec (anything smaller: pick a default and record it in `docs/DECISIONS.md` as "[Claude Code: choose]"); failures you can't fix without changing a spec requirement; anything destructive or outside the repo. When stopping, ask everything at once.
