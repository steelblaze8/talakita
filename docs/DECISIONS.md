# Decisions

Choices made where the handoff said "[Claude Code: choose]" or left a gap. Newest last.

## D1 — Styling: plain CSS with design tokens (no framework)
- One global stylesheet with CSS custom properties (`src/styles/global.css`); CSS Modules for per-screen styles as screens arrive.
- **Why:** zero runtime and zero build deps, smallest bundle, the app has few screens. Tokens keep contrast/tap-size rules in one place (`--tap-min: 3rem` = 48px, rem units respect system font size).

## D2 — Routing: hash-based routing
- Routes live in the URL hash (`#/history`, `#/reports`, …).
- **Why:** GitLab Pages has no SPA rewrite; hash routes need no 404 fallback and work under any subpath and offline from the service worker. Implementation (tiny in-house hook vs. `react-router` HashRouter) decided in M4 when there's more than one screen; leaning in-house to keep the bundle small.

## D3 — Pages base path
- `vite.config.ts` resolves `base` from `VITE_BASE` (default `/`), normalised to start and end with `/`. Manifest `start_url` and `scope` use the same value.
- CI sets `VITE_BASE` from `actions/configure-pages`' `base_path`, so it works for project sites (`/<repo>/`), user sites and custom domains (`/`) without editing config. (Originally derived from GitLab's `CI_PAGES_URL`; changed by D11.)

## D4 — Service worker registration
- `registerType: 'prompt'`, `injectRegister: false`; registered from `UpdatePrompt` via `virtual:pwa-register/react`. Shows "New version available — Tap to refresh"; never reloads on its own.
- Built in M1 (spec puts it in M9) because it's the cleanest way to register the SW at all; M9 adds "Check for update" in Settings.

## D5 — Separate Vitest config
- `vitest.config.ts` is separate from `vite.config.ts` so the PWA plugin never runs during unit tests. Coverage is measured on `src/domain/**` only, with 90% thresholds on lines/branches/functions/statements.

## D6 — Lint-enforced architecture
- ESLint `no-restricted-imports`: `src/domain` cannot import React, Dexie, `src/data` or `src/ui`; nothing outside `src/data` may import `dexie`.
- `tests/copy-rules.test.ts` scans `src/` source (comments stripped) for banned UI words; `src/copy.ts` is the only allowed holder of the footer text.

## D7 — TypeScript strictness
- Beyond `strict`: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` (matches the optional fields like `cashReceivedCentavos?` / `voidReason?` honestly), `erasableSyntaxOnly`.

## D8 — E2E runs against the production build
- Playwright `webServer` runs `npm run build && npm run preview` on port 4173 so the real service worker is under test. Projects: `android` (Pixel 5, Chromium) and `iphone` (iPhone 13, WebKit).
- The offline smoke check is skipped on WebKit: Playwright's WebKit doesn't reliably serve from the SW cache when `setOffline(true)`. Revisit for the full offline E2E in M9 (data persistence offline can still be checked on WebKit).

## D9 — Placeholder icons
- `scripts/gen-icons.mjs` generates simple PNG/SVG icons (green square, gold coin) with no dependencies. Replace with a real logo later (HANDOFF §13: keep "Kita" prominent).

## D10 — Project location and tool versions
- Repo lives at `Code Projects/talakita`, default branch `main`.
- Versions at scaffold: Node 24, Vite 8, React 19, TypeScript 6, Dexie 4, vite-plugin-pwa 2, Vitest 5, Playwright 1.65, ESLint 10. CI uses Node 24 on `ubuntu-latest` and `mcr.microsoft.com/playwright:v1.65.1-noble` for E2E.

## D11 — GitHub Actions + GitHub Pages instead of GitLab (owner decision, deviates from HANDOFF §3/§11)
- GitLab.com shared runners required credit-card identity verification, which the owner declined. Moved CI/CD to GitHub Actions and hosting to GitHub Pages.
- `.github/workflows/ci.yml` keeps the §11 shape: `lint` (ESLint + `tsc --noEmit`) → `unit` (Vitest + coverage) → `e2e` (official Playwright image) → `build` → `deploy`. There is no separate install job: each job runs `npm ci` with `setup-node`'s npm cache.
- `deploy` runs only on pushes to `main` and needs every other job; pull requests run everything except deploy. Playwright report + traces are uploaded as artifacts on failure; coverage is always uploaded.
- GitHub Pages on the free plan needs a **public** repo. A private repo needs a paid plan for Pages.

## D12 — Rates applied in integer basis points
- `applyRate(amount, rate)` converts the rate to basis points (0.20 → 2000) and computes `floor((amount × bps + 5000) / 10000)`. That's exact half-up with no floating point. `SENIOR_PWD_RATE` stays the named `0.20` the spec asks for.
- The same function is used for the 3% and 8% tax estimates. (A 20% discount can never land exactly on a half centavo; 3% can, e.g. ₱1.50 → 4.5 → 5 centavos.)

## D13 — Pricing entry point and VAT extensibility
- `computeOrder(lines, { vatMode })` picks a per-line discount strategy from a `PRICING` map. Only `'nonVat'` exists. VAT mode will be another entry; callers won't change.
- `createOrder` builds the order + item records with injected `now`/`newId` so it stays pure. It refuses an empty cart and a cash amount below the amount due (the checkout UI shows the error state before Save).

## D14 — Merge details
- Tie on `updatedAt` keeps the local record, so re-importing the same file changes nothing. Timestamps are compared as instants (`Date.parse`), not strings.
- If one file contains the same id twice, the newest copy counts.
- A menu share uses the backup envelope with `kind: 'menu'` (products only, no settings). A file without `kind` is treated as a full backup.
- Backup migrations are a `version → version+1` map, run in order on the raw object before validation. The map is empty while schema is v1. A missing step is reported as an error rather than importing half-upgraded data.
- Settings inside a backup are parsed and validated, but **merging never overwrites local settings**. Restoring onto a fresh phone (setup not done) may adopt them; that is decided in the data/UI layer (M8).

## D15 — Senior/PWD log shape
- One row per non-voided order that has at least one senior/PWD line. Multiple people on one order are joined with `"; "` in the name / ID / type cells.
- "net" in the log = gross of the discounted lines − their discount (not the whole order's net). Voided orders are excluded, since their discount never happened.

## D16 — Reports and CSV
- Daily/period summaries group per phone by `deviceId` and label each phone with the most recent staff name used on it.
- CSV uses CRLF line endings (Excel default) and writes booleans as `yes`/`no`. Voided orders **are** included in sales/orders CSV with `voided = yes` and the reason, so the export is a full audit trail. Totals in the app still exclude them.
- Report aggregation lives in the domain now (M2) rather than M7 so the CSV and log logic are tested alongside it.

## D17 — Backup reminder and time helpers
- Reminder shows when there's no valid `lastBackupAt` or it's **more than** 7 × 24 h old.
- Day/quarter grouping always uses `Intl` with `Asia/Manila`. Order lists by day use a half-open UTC range on the `createdAt` index (`dayRangeToUtc`).
- Imported timestamps are normalised to `toISOString()` form so string-ordered index queries stay correct.

## D18 — Data layer shape (M3)
- `src/data/db.ts` defines Dexie schema v1. Indexed: `products(id, sortOrder, category)`, `orders(id, createdAt, deviceId, updatedAt)`, `orderItems(id, orderId)`, `meta(key)`. `settings` is one row under the out-of-line key `'settings'`. Booleans aren't indexed because IndexedDB can't index them.
- Table properties use `declare` rather than `!`. With ES2022 class fields, `!` would reset Dexie's tables to `undefined` after `super()`.
- Repositories are plain async functions that take the db plus optional `Deps { now, newId }`, so tests get a deterministic clock and ids. The UI uses `getDb()` (one lazily-opened shared db) and the `useLiveQuery` hooks in `src/data/hooks.ts`.
- **deviceId** is created once in `meta` on first use (in a transaction, so two calls racing agree) and copied into settings at onboarding. `updateSettings` can never change it.
- `getSettings` returns `null` before onboarding (`useSettings()` is then `undefined` = loading, `null` = not set up).

## D19 — Append-only enforced in code, not only by convention
- Domain `isAllowedOrderChange(before, after)`: only `voided`/`voidReason`/`voidedAt`/`printStatus`/`updatedAt` may differ; a void can't be undone or rewritten; a void needs a reason and `voidedAt`. `isAllowedItemChange`: saved items never change.
- The orders repository exposes only `recordSale` (uses `add`, so an existing id is never overwritten), `voidOrderById` and `setOrderPrintStatus`, and checks every write with the guard. There is no delete function.
- Merge import uses the same guard: a newer copy that edits a saved order's amounts or items is **rejected** (counted as "not applied" in the summary), not applied. An earlier merge rule just said "newer wins".
- `importFile` reads local data, plans and writes in **one transaction**, so it all applies or none does. A bad file writes nothing, not even `lastImportAt`.
- `markBackupDone` is separate from `exportBackup`, so a cancelled share doesn't count as a backup.

## D21 — UI structure (M4)
- **Router:** in-house hash router (`src/ui/router.ts`, about 30 lines, `useSyncExternalStore` on `hashchange`). This settles D2: no react-router dependency.
- **Styling:** one global stylesheet with tokens and a few component classes. No CSS Modules for now; the screens are few and share most styles. Revisit if the stylesheet grows hard to manage.
- `App` shows a blank splash while settings load, onboarding when settings are `null`, and otherwise the shell with a bottom nav. Nav tabs are added as screens are built: currently Order (a placeholder until M5) and Products.
- No component unit tests (that would need jsdom + Testing Library). UI behaviour is covered by Playwright on both phone projects; business rules stay in the domain tests.

## D22 — Onboarding details
- Six steps: business name → staff/phone name → tax → main phone? → products → install. Settings are saved only on **Start selling** (`onboardingDone: true`, `taxBase: 'gross'`); products are saved as they're added, so they survive a reload mid-setup. Answers typed so far do not survive a reload; that's acceptable for a setup that takes under 2 minutes.
- The device id is created when the user leaves the staff-name step (§6.1 step 2).
- `navigator.storage.persist()` is requested on finish. The install step uses `beforeinstallprompt` when available, Safari "Share → Add to Home Screen" steps on iOS, and a generic browser-menu hint otherwise. M9 polishes this.
- "Import menu" uses a new `importMenuFile` that takes **only products**, even if the user picks a full backup. A menu import never brings in another phone's sales.

## D23 — Products screen
- Products are grouped by category in menu order. Tap a product to edit inline (name, price, category, ↑/↓ move, hide/show).
- ↑/↓ move a product within its own category (the swap is with the nearest product of the same category), so moves never jump across category groups.
- The category field is free text with suggestions from existing categories. Renaming a category = editing each product's category.

## D24 — File sharing and E2E strategy
- `shareOrDownload` tries the Web Share API with files, then falls back to a download. The download link and blob URL are cleaned up after 30 s.
- E2E: the **Android** project forces the download fallback. The **iPhone** project uses a fake share sheet, because that's the real path on iOS Safari and Playwright's WebKit can't save blob downloads. Two browser contexts act as two phones.

## D25 — Cart and Senior/PWD marking (M5)
- Cart logic is pure domain code (`src/domain/cart.ts`, tested). The UI keeps the cart in a React context above the order/checkout/products screens.
- **The cart is saved to `sessionStorage`**, so a reload or an update tap mid-sale doesn't lose the order. It's cleared on Save. It is not kept across app restarts, so a stale cart doesn't greet the seller the next day.
- **Marking is per unit.** Choosing Senior/PWD on "Pancit ×3" splits off "Pancit ×1 (Senior)" and leaves "Pancit ×2". The marked line has its own +/−. Choosing None merges it back. Grid taps and long-press "set quantity" only touch the unmarked units.
- The same product at a different price (edited mid-order) becomes a separate line, so the price snapshot stays honest.
- Beneficiary details are a list of optional people (type, name, ID) shown once something is marked. They're dropped when nothing is marked, so stray details never attach to an undiscounted sale.
- Cash received is optional. If it's entered and is less than the amount due, Save is disabled with "Short by ₱X" (it matches the domain rule in `createOrder`).

## D26 — Order screen interactions
- Tap = +1 (a normal click, so keyboard Enter/Space work). Long-press (500 ms) opens "set quantity". Right-click and Android's context-menu gesture also open it; iOS gets the timer. Moving more than 10 px cancels a long press, so scrolling doesn't trigger it.
- Category tabs appear only when there are 2+ categories. A horizontal swipe on the grid moves between categories (the grid uses `touch-action: pan-y` so vertical scrolling still works).
- The sticky bottom bar (cart total → Checkout, Save, New order) sits just above the nav, where the thumb already is. A typical sale is 3 taps: product → bar → Save (E2E counts them).
- After Save, the slip replaces checkout in history (`navigate(..., { replace: true })`), so Back doesn't reopen an emptied checkout.

## D27 — Order slip model
- `buildSlip()` (domain) produces one structured model: business, Manila date/time, staff, short order ref (last 6 hex of the id), lines with discount rows, totals, cash/change, void info and the **footer as a required field**. Renderers: `OrderSlip.tsx` (screen) and `slipToText()` (32-column text for 58 mm printers, Phase 2), with a snapshot test. An image renderer comes in Phase 2.
- The footer text has one source: `SLIP_FOOTER` in `src/copy.ts`, used by the domain too. E2E banned-word checks allow exactly that sentence and nothing else.

## D28 — History and void (M6)
- History loads the last 7 Manila days and grows 7 days at a time ("Show 7 more days"). That keeps rendering small for a busy stall without paging code. Each day header shows the non-voided net total, the order count and the voided count.
- The phone filter appears only when 2+ phones have orders in view. Each phone is labelled with its latest staff name.
- `#/slip/:id` = the slip right after Save ("Order saved.", **New order**). `#/order/:id` = a past order opened from History (**‹ Back to history**). Both can void.
- Void asks for a reason (free text plus quick chips: Wrong item / Entered twice / Customer cancelled) and says plainly that it can't be undone. Voided rows stay listed, struck through, with "Voided: <reason>". The slip shows "VOIDED: <reason>" and keeps its footer.

## D29 — Reports and Settings (M7)
- Reports has a **Day | Quarter** switch. Day shows the summary for a picked date (no future dates). Quarter shows the summary for one of the last 8 quarters plus the tax estimate. Each view shows the Senior/PWD log **only if that period has ≥ 1 non-voided senior/PWD order**.
- A per-phone breakdown table appears only when 2+ phones sold in the period.
- The tax estimate always states its base ("gross sales (before Senior/PWD discounts)" or net), that voided orders are left out, and the disclaimer. 3% also shows the 2551Q due date (quarter end + 25 days). 8% shows year-to-date sales, the year-to-date estimate and this quarter's part. `unset` shows a prompt with a link to Settings.
- The Senior/PWD log is a table in a horizontally scrollable box (8 columns don't fit a phone width), one row per order.
- Settings was started here because the tax type and base have to be editable for the estimate. It covers business name, staff/phone name (new orders only; past orders keep their saved name), tax type and tax base, with "ask your bookkeeper" text. M8/M9 add the data and app sections.
- The bottom nav now has 5 tabs: Order, History, Reports, Products, Settings.

## D30 — Backup, restore, merge, CSV (M8)
- **Settings → Backup:** "Back up now" shares the full JSON (share sheet, or Downloads). `lastBackupAt` is recorded only when the file was shared or saved, not when the share was cancelled. The last backup date is shown.
- **Settings → Restore or merge:** merges any TalaKita backup (§5.6) and shows "Imported: X new orders, Y updated, Z skipped". This phone's settings are never changed by a merge.
- **Restore on a new phone** is offered on setup step 1 ("Moving to a new phone?"). It needs a full backup with settings, adopts the business/tax settings, and skips the rest of setup. The new install keeps **its own device id** (it never pretends to be the old phone), so its new sales are told apart from the old phone's. Menu files are refused there with a pointer to "Import menu".
- **CSV export:** pick one of the last 8 quarters or custom dates. "Sales CSV" and "Orders CSV" are side by side; "Senior/PWD log CSV" is a separate button with a privacy note, never bundled. Filenames follow §7.1 (`talakita-sales-2026-Q4.csv`, `…-2026-11-01_to_2026-11-29.csv`).
- **Backup reminder** on the Order screen when there's no valid backup or it's more than 7 days old, **but only once at least one order exists** (a brand-new install has nothing to protect yet). It has a one-tap "Back up now".

## D31 — Schema v2: `OrderItem.lineNo`
- Found while testing CSV in M8: items were read back in **random UUID order** (IndexedDB returns them sorted by primary key), so slips and CSVs could list items in a different order than they were rung up.
- Fix, following the §10 rule for schema changes:
  - `lineNo` (0-based position) on every item, set by `createOrder`;
  - Dexie **v2** adds a `[orderId+lineNo]` index, and its upgrade numbers existing items per order by id;
  - backup migration **v1→v2** does the same to imported v1 files;
  - the guards require `lineNo` from v2 on, and repositories return items sorted by (order, lineNo).
- Tests: the real v1→v2 backup migration, a v1 database opened by the app (upgrade keeps data and the device id), a v2 file missing `lineNo` rejected, and items returned in rung-up order whatever their ids.
- v1 data has no record of the original order, so after the upgrade those items are ordered by id. That only affects test data made before this change.

## D32 — Lint: `_`-prefixed unused variables are allowed
- `@typescript-eslint/no-unused-vars` ignores names starting with `_` (e.g. dropping a key while destructuring in tests).

## D33 — PWA polish (M9)
- **Settings → Home screen:** the same install help as setup. On iPhone it adds a plain warning that Safari may delete data of sites not opened for a while, and that installed apps are kept.
- **Settings → Storage:** shows whether `navigator.storage.persisted()` is granted. If not, a "Protect my data" button asks again. If the browser can't promise anything, it says to keep backups.
- **Settings → App:** the version (from package.json) and **Check for update**. That calls `registration.update()` on the registration `UpdatePrompt` remembers and reports found / latest / offline / unavailable. A found update raises the existing "New version available — Tap to refresh" banner. Nothing reloads automatically, and the session-stored cart (D25) survives the tap.
- **Offline E2E** (§9.2): after the first load the phone goes offline, records two sales, and the totals are right.
  - **Chromium:** also reloads while offline. The shell comes from the service-worker cache and the data from IndexedDB.
  - **WebKit:** skips the offline reload (Playwright's WebKit doesn't reliably serve from the SW cache, D8). It goes back online and reloads to prove nothing was lost.
- The update banner itself isn't E2E-tested: making a "new" service worker appear mid-test would need a second build. It's a thin wrapper around vite-plugin-pwa's `needRefresh`.

## D34 — Release (M10)
- All milestones pushed to `main`. GitHub Actions run #4 (M6–M9) passed lint, unit, e2e (about 2 min on 2 workers in the Playwright container), build and deploy. The app is live at https://steelblaze8.github.io/talakita/ with base `/talakita/`; the manifest `start_url` and `scope` match and the service worker is served.
- A race in the E2E helper `quickSale` (checking tile visibility right after a tab click) was fixed before it could flake in CI.
- Each milestone was gated on: unit + coverage thresholds, lint, typecheck, and the full E2E suite on both phone projects, run twice in a row to catch flakiness.

## D35 — Hardening after the external review (v0.2.0)
- **Sums take a list, not rest arguments.** `addCentavos(...xs)` became `sumCentavos(xs)`. Spreading a year of orders into one call overflows the engine's argument limit (about 65k on JavaScriptCore), which would have crashed Reports for busy sellers. There's a test with 150k orders.
- **CSV formula injection.** Text cells starting with `= + - @`, tab or CR get a leading `'`. Plain numbers like `-2.01` are left alone, so negative amounts still import as numbers.
- **Storage failure / crash screen.** Dexie's `liveQuery` waits forever when IndexedDB can't open, without raising an error. So the app opens the database explicitly (`openDb()`, cached) and hands that promise to React 19's `use()` under `Suspense`; a failed open throws to the top-level `ErrorBoundary`. `classifyCrash` (`src/ui/crash.ts`) separates storage problems (explain, Reload) from render errors (Reload, Back up now, details). `UpdatePrompt` sits outside the boundary, because installing a fixed version is a way out of a crash.
- **Imported totals must agree** (`checkOrderTotals` in `parseBackup`). The rules: each line = price × qty, each order's items add up to its gross and discount, net = gross − discount, discount ≤ line total, and every item has its order in the file. If any check fails, the whole file is refused before anything is written. This is stricter than per-row rejection, because a file with wrong numbers can't be trusted anywhere.
- **Restore is one transaction.** Data merge and settings adoption either both happen or neither does.
- **CSP** as a `<meta>` tag injected only at build time (the dev server needs inline scripts). It allows `'self'` only, plus `data:`/`blob:` for images. E2E runs against the build and fails on any CSP console violation.
- **Supply chain.** GitHub Actions are pinned to commit SHAs (tag in a comment). Dependabot opens weekly PRs for npm and actions. `@playwright/test` is ignored there because it must move together with the CI container tag.
- **Not adopted:**
  - A formatter: a repo-wide reformat would bury the history for little gain at this size. ESLint plus review is enough for now; revisit if more people contribute.
  - A pre-commit hook: CI catches the same things.
  - React Testing Library: screens are covered by E2E on both phones, and the pure parts (`cart/store.ts`, `crash.ts`) now have unit tests.
  - Branch protection and PR-only merges: the owner's process call, made in GitHub settings.

## D36 — Enhancement v2, M1: schema v3 (HANDOFF_v2 §1)
- **Numbering.** HANDOFF_v2 calls this bump "schema version 2", but the repo was already at v2 (`OrderItem.lineNo`, D31), so it ships as **v3**. Its "v1 backup" requirement becomes "v1 and v2 backups import", and both are tested. "GitLab CI" in the handoff means the GitHub Actions pipeline (D11).
- **`Option` is `ProductOption` in code**, so it doesn't shadow the DOM's global `Option` constructor. The fields are exactly as in the spec.
- **One source of defaults.** `upgradeProductToV3` / `upgradeItemToV3` (domain) are used by both the Dexie `version(3)` upgrade and the v2 → v3 backup migration. A local item upgraded by Dexie and the same item from an old backup file therefore come out identical, and the append-only merge check treats re-importing an old file as "skipped", not "rejected". A test covers exactly this.
- **Defaults:**
  - Products get `optionGroups: []` and `needsPriceReview: false`. Existing prices are the seller's own, so nothing needs review.
  - Items get `selectedOptions: []` and `displayName = productName`.
  - `templateKey` stays absent.
- **Import validation** now covers option groups, option snapshots and day closes. A day close must satisfy its own arithmetic (expected = starting + sales, variance = counted − expected, business date in `YYYY-MM-DD` form), the same idea as D35's order-total check.
- **Day closes merge newer-wins**, like products. A re-close is a new record with `supersedesId`, never an edit, so there's no append-only rule to add. Menu files never carry day closes.
- `dayCloses` indexes: `businessDate` and `deviceId` (close screen and daily summary), plus `updatedAt`, matching the other tables.

## D37 — Enhancement v2, M2: option rules (HANDOFF_v2 §2.1–2.4, §2.7)
- **Where the rules live.** `src/domain/options.ts` holds pricing, validation, snapshot, display name, defaults, quick-add, price range and editor cleanup. The cart gets `addConfiguredToCart` and `repeatLast`; with no option groups, `addConfiguredToCart` behaves exactly like `addProductToCart` (tested).
- **Merge key** = productId + product name + unit price + sorted option ids, plus discount type (the spec's key, with name and price added as before, so a menu edit in the middle of a sale starts a new line). Option lines never merge with the simple version of the same product.
- **Required choose-several groups** (the spec only defines required choose-one) need at least one option. Optional ones allow zero or more.
- **Repeat last** remembers the entry most recently added to (`Cart.lastKey`), even when the add merged into an older line. It always adds one *unmarked* unit, because a repeat is for the next customer, not the same senior. If the last line was removed, it falls back to the cart's last line.
- **Slip/checkout naming [Claude Code: choose].** The slip line name is `displayName` ("Milktea – Okinawa, 700ml, Pearls"), with no separate options list, because the display name already carries them and the 32-column slip wraps long names. The checkout UI (M3) shows the product name with the options underneath in smaller text, which reads better on a narrow screen.
- **Price edit clears "Check price"** (E5 §3.3) inside `editProduct`, so every edit path gets it. Setting the same price again does not clear it; the seller uses "Price is correct" for that.
- **Option group order.** In the editor's list, order is authoritative: `cleanOptionGroups` renumbers `sortOrder` 0, 1, 2… and the editor builds its list from `sortedGroups`.
- **Sales by option** groups by the *snapshot* names, so an option renamed later shows under the name it was sold as. A line counts under each of its options, so Size rows and Flavor rows each add up to the same cups and are not meant to be summed together. The UI will say so.
- **Sales CSV**: new `options` column right after `product` ("Size: 700ml; Flavor: Okinawa"), empty for simple items. `product` stays the bare product name.

## D38 — Enhancement v2, M3: options UI (HANDOFF_v2 §2.5–2.7)
- **Order grid.** A product with options shows "from ₱89.00", its lowest valid price. Tap opens the option sheet. Long-press adds one with the defaults when those are a complete choice; otherwise it opens the sheet (spec). Simple products are unchanged: tap +1, long-press sets quantity.
- **Option sheet.** Chips act as radio buttons in choose-one groups and as toggles in choose-several groups. Tapping the chosen chip clears it only in an optional choose-one group. Hidden options aren't shown. The unit price updates live. "Add to order" stays disabled and the sheet says what's missing ("Choose Flavor to add.").
- **Repeat last** sits above the cart bar and shows what it will add ("↻ Milktea – 700ml, Pearls +1"), so a mis-tap is visible. It's hidden when the cart is empty.
- **Checkout** shows the product name with the options underneath in smaller text (D37). Button labels use the full display name, so two lines of the same product stay distinct for screen readers and tests.
- **Hiding a group = hiding all its options** (groups have no flag of their own). A required group with nothing visible no longer blocks a sale (`isRequiredNow`). Options and groups that were *saved* can only be hidden; ones added in the current editing session can be removed before saving.
- **Editor saves options separately** ("Save options") from name, price and category, so a half-built option list never blocks a quick price change. The price range preview updates as you type.
- **Sales by option** appears in Reports (day and quarter) only when something with options sold. It's one table per group, with a note not to add groups together.

## D39 — Enhancement v2, M4: starter menus (HANDOFF_v2 §3)
- **Templates [Claude Code: choose].**
  - Milktea and Carinderia ship as JSON in `src/templates/`. Coffee, Merienda/Snacks and Bakery are **omitted**, not stubbed as "coming soon", per the spec's preference: an empty card is a dead end.
  - Milktea models flavors as **one product with a Flavor group** (Classic Milktea, Cream Cheese Milktea, Fruit Tea…), as preferred. Size is a choose-one group with a default; Add-ons is choose-several.
  - Carinderia rice meals have an optional Add-ons group (extra rice, egg). Fried chicken has a required "Part" group with a default, so long-press still adds instantly.
  - Every file has a `note` saying its prices are round placeholders, not market data.
- **Validator [Claude Code: choose]: hand-written** (`templateProblems`), the same approach as backup import (`backup.ts`), so no zod in the bundle. Template prices must be plain `"89"` / `"89.00"`, since we write these files. A unit test validates every bundled file. At runtime an invalid file is skipped rather than crashing setup.
- **`needsPriceReview`:**
  - Set to true for template items whose price wasn't changed on the review screen.
  - Cleared by a price edit (D37) or by "Price is correct".
  - Products from a menu file (Share/Import menu, the "custom starter file") always arrive with it false.
  - Full-backup merges keep whatever the file says, since that is the phone's own state.
  - The "N prices to check" banner counts only products on the order screen; hidden ones still show their badge.
- **Selling unreviewed products [Claude Code: choose]: not blocked**, per the spec's preference. The Products list shows a badge and the order grid a small dot.
- **Onboarding.** The products step opens on "Choose a starter menu" (template cards, Start blank, Import a menu file). Once the phone has products it shows the usual list and form, so a reload mid-setup never hides what was saved. A menu import's success message is lifted into the step, because the import button unmounts when the list appears (a bug found by E2E).
- **Dedupe.** "Add from template" dedupes by `templateKey`: rows already on the phone show "Already added" and can't be ticked. CSV import dedupes by name + category (case-insensitive, trimmed); the seller chooses Skip or Update price for all duplicates, and a name repeated within one file counts once (the first row wins).
- **CSV import.** Valid rows are saved in one transaction. A blank category becomes "Other". `active` also accepts y/n, true/false, 1/0 and oo/hindi. The sample CSV shows a quoted name, ₱ and comma prices, and a hidden row.

## D40 — Enhancement v2, M5: end-of-day close (HANDOFF_v2 §4)
- **All sales count as cash.** Payment types aren't tracked yet, so expected sales = this device's non-voided net sales for the Manila business date, and the close screen says "All sales are counted as cash." When payment types are added, `expectedSalesFor` must sum only cash sales. That's the one place to change.
- **Each phone closes its own day.** Expected sales never include orders merged in from another phone (tested both in the domain and E2E).
- **"Sales changed" detection** goes beyond comparing sums. A close is stale when the recomputed expected sales differ from the snapshot, *or* when an order for that date on this device was created or voided after the close. That catches a void followed by an equal new sale. Re-closing creates a new `DayClose` with `supersedesId`; history keeps both ("Re-closed" marker), and the newest unsuperseded close is current.
- **Reminder time [Claude Code: choose]: fixed 8:00 PM Manila**, not a setting. A setting would need a new field in `Settings`, which is part of the backup format, for little gain. The banner on the order screen offers "Close day" and "Later" (hidden until the next visit), and disappears once this phone has closed today.
- **Denomination counter.** It has rows for ₱1000/500/200/100/50/20 bills (counts) and one coins amount in pesos (₱20 coins go there). It's stored as `denominations` (bill value → count, `coins` → centavos), and must add up to the counted cash.
- **Note** is optional; its label changes to "why is it over or short?" when there's a variance. It's limited to 200 characters.
- **Dates.** The date picker's `max` is today, and a typed future date is ignored. The domain also refuses future dates. Past dates are fine.
- **Daily summary** (Reports → Day) shows "Closed by <phone> · Short ₱x" for each phone's current close, a "Sales changed" tag when stale, and an "All phones" line (sums of expected cash, counted cash and variance) when more than one phone closed that date. The "Close day" entry sits at the top of Reports.
- **CSV.** `talakita-day-closes-<range>.csv` is available in Settings → Your data with the spec's columns. Re-closes are included and flagged `superseded`. `closed_at` is in Manila time.
- **E2E helpers.** `backUp` / `mergeIn` moved from `data.spec.ts` to `e2e/support.ts` so the two-phone close test reuses them.

## D41 — INTERIM: the seller's real menu seeded in code (owner request, after v0.3.0)
- **This is temporary and seller-specific.** It is to be replaced by the template picker later. `src/templates/seed-menu.json` (key `seed-v1`, name "Our menu") holds the seller's real menu: Piña Colada ₱130, Hibiscus ₱100, Lemon ₱80 with a required Flavor group (Plain +₱0 default, Flavored +₱20; flavor names TBD), Cheese & Beef Quesadilla ₱150, Pita Wrap ₱120. It uses the E5 template schema; `pricesConfirmed: true` means its products never get "Check price". To remove the seed: delete the JSON file and the `SEED_MENU` export, and the onboarding step falls back to the plain starter-menu choice.
- **"Applied only on first run when the products table is empty."** The seed can't be written silently at startup, because that would make "Start blank" impossible (products are never deleted). So the products step of setup shows the seed **preselected and editable** (untick items, change prices) with one tap, "Use this menu", alongside Start blank, the generic templates and Import a menu file. Saving goes through `addProductsIfEmpty`, which checks inside the transaction that the phone has no products at all, hidden ones included. A second launch, a reload, or a phone with any product, edited or hidden, is never touched. The seed is only offered while the phone has no products.
- **templateKeys** are `seed/<slug>`. A versioned template key ("seed-v1") uses its base name as the templateKey prefix (`templateKeyPrefix`), so a later `seed-v2` keeps the same keys. Dedupe works by templateKey as for every template: "Add from template" (where "Our menu" is listed first) marks seeded items "Already added", and a backup merge carries the keys along.
- Tests: the seed validates. Its 5 products are 13000/10000/8000/15000/12000 centavos with no price review. Lemon + Flavored = 10000. A second launch adds nothing. An edited or hidden product survives. E2E covers setup, the Lemon Flavored order line, reload and Start blank.

## D20 — Testing the data layer
- Vitest loads `fake-indexeddb/auto` via `setupFiles` (it must load before Dexie is imported). Each test gets its own uniquely named db, deleted afterwards.
- Coverage now includes `src/data` with the same 90% thresholds as the domain. `hooks.ts` is excluded: it's thin `useLiveQuery` wrappers, covered by E2E once screens use them. Only `manilaDayStartUtc` (turning a day into a UTC instant for range queries) uses the fixed UTC+8 offset, which is safe because the Philippines has had no DST since 1978.

## D42 — Enhancement v3, E7 M1–M2: E2E page objects (HANDOFF_v3 §1)
- **CI is GitHub Actions, not GitLab** (D11): "merge requests" = pull requests, the "pages" job = `deploy`. Pull requests run lint, unit, `npx playwright test --grep @smoke` and build; pushes to main (and manual runs) run every E2E test, and `deploy` needs all jobs. The HTML report, traces and videos upload as an artifact on failure.
- **Tags are enforced, not just conventional.** The shared fixtures (`e2e/fixtures`) have an automatic fixture that fails any test not tagged with exactly one of `@smoke` / `@regression`. Specs may only import `test`/`expect` from the fixtures (ESLint), so no test can skip the check. Until the migration finishes (M3), legacy specs in `e2e/*.spec.ts` are untagged: they still run on main but not in the pull-request smoke set.
- **Seeding** writes IndexedDB directly (`e2e/utils/idb.ts`): open the app, wait for the setup screen (the app has created its Dexie schema by then; waiting only for `indexedDB.databases()` hung WebKit), write rows, reload. Builders (`e2e/data/builders.ts`) take prices in pesos and store centavos; `anOrder()` uses the app's own `createOrder`, so seeded totals always add up.
- **Long-press without sleeps.** The page object presses the mouse and waits for the outcome (the sheet, or the cart bar changing), then releases. The old `waitForTimeout(LONG_PRESS_MS + 200)` is gone.
- **Banned-words check** is a custom matcher, `expect(page).toHaveNoBannedWords()`, so the assertion stays in the spec.
- **App changes for testability:** `data-testid="slip-footer"` on the order slip footer (the test previously located it by the `footer` tag, i.e. DOM structure).
- **Devices:** Pixel 7 (Chromium) and iPhone 14 (WebKit), defined once in `e2e/utils/devices.ts` and reused by the `phoneA`/`phoneB` fixtures so second phones emulate the same device (the old `browser.newContext()` calls didn't).
- **Lint** (`eslint.config.js`): `eslint-plugin-playwright` recommended plus no-wait-for-timeout/selector, no-element-handle, no-eval, no-force-option, no-networkidle on the new structure; `no-restricted-syntax` / `no-restricted-imports` fail on `expect` in `e2e/pages|components` and on `locator`/`getBy*`/`$` calls or `waitForTimeout` in `e2e/specs`. Verified against a deliberately bad sample (7 errors), then the sample was deleted.
## D43 — Enhancement v3, E7 M3: every E2E spec on page objects (HANDOFF_v3 §1.5)
- **All 11 legacy specs and `e2e/support.ts` are gone.** Specs now live in `e2e/specs/{onboarding,orders,products,reports,day-close,backup-merge,offline}/`; page objects in `e2e/pages/` (Onboarding, Order, Checkout, Slip, History, Reports, DayClose, Products, ProductEditor, Settings, plus `AppShellPage` for head tags/crash screen and `App`, which bundles every page of one phone); components in `e2e/components/` (BottomNav, CartBar, OptionSheet, TemplateReview, VoidSheet, ProductForm, Toast, BackupBanner, CheckPriceBadge). `RepeatLastStepper` arrives with E6. ESLint now applies the E2E rules to all of `e2e/`.
- **Seed vs click.** A spec clicks through only the flow it tests (setup, sales, voids, closes, backups, merges, imports, option edits). History lists, report totals, CSV exports, the options menu, template products and second-phone data are seeded with `seedApp({ settings, menu | products, orders })` / `seedOn(phone, …)`. Seeded orders get the phone's device id and staff name, one second apart in list order (oldest first). `fromTemplate()` builds products with the app's own `productsFromTemplate`, reading `src/templates/*.json` with `fs` because Node can't import JSON without import attributes.
- **Coverage kept, not just pass/fail.** Seeding Milktea's options removed the only E2E path through the option-group editor, so a products test now builds those groups in the editor and checks the price range and the order sheet. The two manifest tests were merged into one; the offline test was split so its Chromium-only offline reload runs as its own test (WebKit skips it, as before). Count: 63 → 64 tests per phone; all pass on both phones twice, with 2 expected WebKit skips.
- **No browser branches inside tests.** Per-browser expectations are lookup tables (update status, install help), and browser-limited cases use a conditional `test.skip` (`playwright/no-skipped-test` allows conditional skips).
- **No `menu` option.** Playwright reads an array passed to `test.use()` as `[value, options]`, which silently broke `test.use({ menu: [...] })`; menus are passed to `seedApp({ menu })` instead.
- **App changes for testability:** `data-testid="price-dot"` (the "check price" dot on tiles, which is `aria-hidden`) and `data-testid="order-amount"` (History row amount, for the voided strike-through). The manifest link and CSP meta are found by their standard `rel` / `http-equiv` attributes in `AppShellPage`; head tags have no accessible role.
- **Files.** `captureFile` waits with `page.waitForFunction` instead of `expect.poll`, so utils never assert. Every phone (the `page` fixture and `phoneA`/`phoneB`) gets file sharing prepared: download fallback on Android, fake share sheet on iPhone.
- **Smoke set (16 tests, 8 per phone):** 3-tap sale, product with options, Senior/PWD discount, void, backup → restore, two-phone merge, offline sale, day close.
## D44 — Enhancement v3, E6 (M4): Repeat-last stepper (HANDOFF_v3 §2)
- **The stack holds cart entry keys.** `Cart.recent` (replacing the single `lastKey`) lists entry keys, most recently added last. One cart entry already is one merge key (product + name + price + sorted option ids, per discount type), so this is the handoff's "stack of line keys" without a second key format. Adding moves an entry to the top (a merge too); removing an entry anywhere (stepper, Checkout ✕/−, quantity 0, unmarking that merges back) drops it; Checkout quantity changes and Senior/PWD splits don't reorder. A cart restored from session storage without a stack (older version) falls back to its last line, so the stepper still shows whenever the cart has items.
- **+ keeps the discount type.** The old Repeat last added an unmarked unit even when the last line was Senior/PWD-marked; E6 says "+ adds one more of that exact line (same product, options and discount type)", so a marked line goes ×1 → ×2 marked and the discount recalculates. The stepper names marked lines "Pancit (Senior)" so it's clear which line − affects.
- **Undo** lives in the cart state (`undo`, never written to session storage) and is offered for 5 seconds (`UNDO_MS`, restarted by each removal). It restores the line at its old position with its quantity and makes it the stepper's line again. If the same line was added again meanwhile, Undo merges into it instead of creating a duplicate. A later − that only decreases (no removal) clears an older Undo.
- **Accessibility:** a `group` "Last added" with "Decrease quantity of <name>" / "Increase quantity of <name>" buttons, 48px (`--tap-min`) targets; the toast is a `status` with an "Undo" button of the same height.
- **E2E:** `RepeatLastStepper` component (in `CartBar`), `e2e/specs/orders/repeat-last.spec.ts` (7 tests: hidden on empty, +/− totals, Undo position, moves to previous, options, Senior recalculation, 5-second expiry with `page.clock`). `CheckoutPage.quantityOf` is now exact, because `getByLabel` substring-matched the stepper's "Decrease quantity of …" while the order screen was still leaving.
## D45 — Enhancement v3, E8 (M5): branding and attribution (HANDOFF_v3 §3)
- **Repo stays public (owner decision).** HANDOFF_v3 §3.3 says the repo stays private, but GitHub Pages on the free plan only publishes from a public repo, and the owner chose to keep it public so the live/beta site keeps working. Ownership is asserted by a proprietary `LICENSE` ("All rights reserved", no use without written permission) that says public visibility grants no rights; `package.json` keeps `"license": "UNLICENSED"`, npm's marker for proprietary code.
- **Manifest and meta from brand.ts [Claude Code: choose]: in `vite.config.ts`, no extra plugin dependency.** The `vite-plugin-pwa` manifest reads `BRAND` (`name` "TalaKita: Sales Tracker", `short_name`, `description` = tagline), and a small `talakita-brand-meta` plugin injects `description`, `author`, `application-name`, `apple-mobile-web-app-title` and fills the empty `<title>` in `index.html` (dev and build). `index.html` no longer names the app or developer.
- **One-file rename, enforced.** `tests/brand-guard.test.ts` scans `src/` (except `brand.ts`), `public/`, `index.html` and `vite.config.ts` for "Steelblaze", the developer/holder names and the contact email (read from `BRAND`, so the guard follows a rename). It caught two doc comments on its first run. The slip text snapshot uses a fixed "Powered by App · Dev" line for the same reason. Docs, `LICENSE` and tests outside `src/` aren't shipped and aren't scanned.
- **App name scope.** Branding surfaces (wordmark, tagline, slip attribution, manifest, meta, title, About) read `BRAND.appName`. Ordinary messages that mention TalaKita ("This file is not a TalaKita backup.") and the backup file format's `app: 'TalaKita'` field were left alone: the format field must never change, and the messages aren't branding. `APP_NAME`/`TAGLINE` were removed from `src/copy.ts` (unused / replaced by `BRAND.appTagline`).
- **About is a section in Settings** (region "About", after App), matching the other Settings sections rather than a new route. Version from `package.json`, build date = Manila date of the build (`__BUILD_DATE__`). Copyright via `copyrightLine()` in `src/domain/branding.ts`: Manila year, "© 2026" in 2026, "© 2026–2027" from Manila New Year 2027, never a backwards range on a wrong clock. Website/Facebook rows render only when set. The positioning note embeds `SLIP_FOOTER`, so the banned-words rule (only the footer may say receipt/invoice) still holds.
- **Slip.** `SlipModel.poweredBy` ("Powered by TalaKita · Steelblaze Solutions"-style, from `POWERED_BY` in `brand.ts`) is part of the model like the footer, so the on-screen slip and the 58 mm text renderer both print it, small, directly above the footer.
- **First run:** wordmark "TalaKita™" (`Wordmark` component: last capitalised word in the second colour, ™ superscript), "by <developer>", then the tagline.
- **Copyright headers in source files [Claude Code: choose]: not added.** No lint/format tooling here makes it cheap, and `LICENSE` covers the whole repo; headers would also put the holder's name in every file, against the one-file rename rule.

## D46 — Enhancement v3, M6: release 0.4.0
- E6 (stepper) and E8 (branding) ship together as **0.4.0** (CHANGELOG), on the existing live site, which the owner uses as the beta for testers (only the owner records sales there today). When a real seller starts using the live URL, move testers to a separate beta (a `beta` branch built into `/beta/` with its own IndexedDB name and service-worker scope, or a host with per-branch URLs), because every site under `steelblaze8.github.io` shares one browser storage origin.
- Regression gate before the push: lint, typecheck, unit tests with coverage, and the full E2E suite on both phones twice; CI then repeats lint/unit/full E2E/build before deploying.
## D47 — E9 sync spike, M1: Dexie Cloud verified against the docs; adapter foundations (HANDOFF_E9)
Branch `spike/dexie-cloud`; nothing here reaches `main` without the owner's approval. Docs read 2026-11-29 (dexie.org/cloud/docs: dexie-cloud-addon, db.cloud.configure(), DexieCloudOptions, SyncState, PersistedSyncState, db.cloud.sync(), login(), logout(), userInteraction, authentication, consistency, best-practices, access-control, Realm, Member, Role, DBPermissionSet, cli, add-demo-users, db.cloud.invites; dexie.org/cloud/pricing; dexie.org/terms). Package `dexie-cloud-addon` 4.4.16 (peer `dexie ^4.4.7`, matches ours).

**Where the docs differ from the handoff (the docs win):**
- **Schema numbering.** The handoff's "schema version 3" ships as **v4** (Dexie and backup `schemaVersion`), because v3 already exists (D35). v1–v3 backups must import.
- **GitLab → GitHub (D11).** "GitLab CI/CD variable" = GitHub Actions secret; "GitLab Pages" = GitHub Pages.
- **No `pendingCount` or `lastSyncedAt` in the API.** `db.cloud.syncState` gives `status` ("not-started" | "connecting" | "connected" | "disconnected" | "error" | "offline") and `phase` ("initial" | "not-in-sync" | "pushing" | "pulling" | "in-sync" | "error" | "offline"), `progress`, `error`, `license`. `persistedSyncState.timestamp` exists but its meaning isn't documented. TalaKita computes both itself (`pendingCount`, a synced per-phone "last synced" row: `syncCoverage`, src/domain/sync.ts).
- **Sign-in is a two-step UI, not one call.** With `customLoginGui: true` the addon emits `db.cloud.userInteraction` prompts (type `email` / `otp` / `message-alert` / `logout-confirmation`, `onSubmit({email})` / `onSubmit({otp})`, `onCancel()`). So the adapter has `signIn(email)` plus `submitCode(code)`, `cancelSignIn()` and an observable `signInStep`. The handoff's `status(): Observable` became `status` / `user` / `store` / `invites` properties of a small `Subscribable` type (get + subscribe), so screens never see rxjs or Dexie types.
- **`db.cloud.logout()` has no documented options** (no `force`). The docs only imply that unsynced changes are lost on logout (there is a logout-confirmation prompt with `numUnsyncedChanges`). Whether synced local data is cleared is not documented: M3 must test it, because "sign-out keeps local data" is a requirement.
- **Invites** are `members` rows with `invite: true`, accepted with `db.cloud.invites` → `invite.accept()` / `reject()` (or the email link). Roles are imported with `npx dexie-cloud import <file>.json` (top-level `roles`), not a `roles import` subcommand.

**Facts that shape the design:**
- **`nameSuffix` defaults to `true`** and appends part of the database id to the IndexedDB name. On a phone that already has data, that would open an empty new database. TalaKita must configure `nameSuffix: false` to keep the existing `talakita` database (M3, with a test).
- **Keys.** Synced tables may use app-provided globally unique string keys (our UUIDs); no `@id` and no prefix needed. Auto-increment is not allowed (we have none). The docs say never change a table's primary key and avoid `Version.upgrade()` on synced tables. So all schema changes for sync land in v4 **before** sync is turned on.
- **Local-only data.** `unsyncedTables: string[]` and `unsyncedProperties: {table: string[]}` exist. Per the handoff, beneficiaries move to a local-only table (v4) rather than relying on `unsyncedProperties`. A pulled object replacing the local one could drop an unsynced property, and that isn't documented either way.
- **Conflicts.** Updates are per property: the later operation timestamp wins, with timestamps adjusted to the server clock. `put()` replaces the whole object. TalaKita's newer-`updatedAt` rule matches for whole-record writes. Voids already use update-style changes; M3 must make sure the repository uses `update()`, not `put()`, for voids and `printStatus`.
- **Sharing.** Realms (`realms`: `realmId`, `name`, `owner`), members (`members`: `realmId`, `email`, `invite`, `accepted`, `roles`/`permissions`) and roles (`[realmId+name]`). Every synced object gets `realmId` and `owner`. Reading is not a permission: realm membership syncs everything in the realm. Writes are controlled per table/property by permission sets (`add`, `update`, `manage`). Owner-only menu editing is feasible (staff role with `add` on orders/orderItems/dayCloses, `update` limited to void fields), with the caveat that creators keep rights over objects they own.
- **Sessions.** Long-lived tokens backed by a non-exportable per-device key, lasting "months or until the user actively logs out". Exact lifetimes and long-offline behaviour are not documented (to measure in M5).
- **Sync triggers.** WebSocket plus eager sync by default. `db.cloud.sync({ wait, purpose: 'push' | 'pull' })` forces a sync. `periodicSync: { minInterval }` works only for installed Chromium PWAs. `tryUseServiceWorker` needs our service worker to import the addon's SW module.
- **Demo users.** Free, unlimited, no seat: `@demo.local` emails imported as `demoUsers`, `db.cloud.login({ grant_type: 'demo', email })`. These make an automated `@sync-live` suite possible without OTP emails (M5).
- **CLI.** `npx dexie-cloud create | whitelist <origin> | export [file] | import <file> | clients | ...`. `dexie-cloud.json` holds the database URL (not secret). `dexie-cloud.key` holds the client id/secret (SECRET). Both are git-ignored (added before creation), and the URL goes in `VITE_DEXIE_CLOUD_URL`.
- **Pricing (dexie.org/cloud/pricing).** Free: 3 production users, 100 MB, plus evaluation users. Pro: €0.12 per user per month, sold as €3/month per 25 seats. On-prem: Business €3,495 / Enterprise €7,995 one-time (Docker). The page is internally inconsistent (unlimited vs 100 seats), so M6 confirms before quoting. **Terms (dexie.org/terms) don't address one shared login on several phones.** Seats are per user identity (verified email). Each device has its own key and tokens must not be copied. The owner should ask Dexie support before relying on shared logins.

**Milestones for this spike [Claude Code: choose]** (the handoff lists the work but not the milestones; pause after each):
1. **M1 (this):** verify docs; install the addon; `VITE_SYNC_ENABLED` / `VITE_DEXIE_CLOUD_URL`; `src/sync` adapter interface + `NoopAdapter` + `FakeAdapter` (sign-in, stores, members, invites, status); contract tests; `pendingCount` / `syncCoverage`; ESLint confinement. Owner creates the Dexie Cloud database.
2. **M2:** schema v4 (`storeSettings` / `deviceSettings` split, local-only `beneficiaries`, phone-sync rows), backup v4 with v1–v3 import, Senior/PWD log reading the local table.
3. **M3:** `DexieCloudAdapter` + db wiring behind the flag (`nameSuffix: false`, `unsyncedTables`, `customLoginGui`), Cloud sync settings screen (email → code), store = realm, invites, first-sign-in upload + summary.
4. **M4:** status chip and detail sheet, report coverage line, backup reminder wording; FakeAdapter data sync across two phones; E2E per §9.2.
5. **M5:** spike preview deploy, live tests with demo users (`@sync-live`), `docs/E9_manual_test.md`, owner's real-phone run.
6. **M6:** answers to §8, `docs/E9_spike_report.md` with cost and go/no-go.

**Built in M1:** `src/sync/types.ts` (contract, `SyncError`), `value.ts` (observable value), `noop.ts`, `fake.ts` (`FakeCloud` shared by several adapters; code `123456`); `src/domain/sync.ts`. Lint: `dexie-cloud-addon` only in `src/sync/**` and `src/data/db.ts`, and the domain may not import `src/sync`, checked against bad samples. `src/sync` is held to the 90% coverage bar; the contract tests found a FakeAdapter bug (accepting an invite while signed out gave the wrong message). The production bundle is unchanged (nothing imports the addon yet).
## D48 — E9 sync spike, M2: schema v4 (HANDOFF_E9 §4–5)
Branch `spike/dexie-cloud`. All schema changes that sync needs land here, **before** sync can be turned on (Dexie Cloud advises against upgrades of synced tables, D47).

**Dexie v4** (`src/data/db.ts`), one upgrade that runs once on each phone:
- `settings` (one row) is split into **`storeSettings`** (synced; `id` = random UUID, `businessName`, `taxRegime`, `taxBase`, `updatedAt`) and **`deviceSettings`** (local; out-of-line key `device`: `deviceId`, `staffName`, `menuOwner`, `onboardingDone`). The old table is read inside the upgrade and then dropped. `lastBackupAt` stays in `meta`, which is already local (the handoff lists it under device settings; same effect, no move needed).
- **`beneficiaries`** (local, key `orderId`: `{ orderId, beneficiaries[] }`) takes the Senior/PWD names and IDs out of `orders`; stored orders no longer have the field. Discount type per line and all amounts stay on the order and its items.
- **`phoneSyncs`** (synced, key `deviceId`: `staffName`, `lastSyncedAt`): each phone's last finished sync, for the "do totals include every phone?" line (D47). Written by the sync adapter from M3/M4 (`recordPhoneSync`).
- `LOCAL_ONLY_TABLES` (`deviceSettings`, `beneficiaries`, `meta`) and `SYNCED_TABLES` are listed in `db.ts`. M3 passes the first to Dexie Cloud as `unsyncedTables`. A test fails if a table is added without being put in exactly one list.

**[Claude Code: choose] The app still works with one `Settings` and with orders that carry `beneficiaries`.** The data layer splits on write and joins on read (`getSettings`, `withBeneficiaries`), so screens and domain rules didn't change. An order recorded on another phone reads back with `beneficiaries: []`.

**[Claude Code: choose] The backup file keeps its v3 shape.** It is the user's own file, and the handoff says it still includes beneficiaries. So orders in the file still embed their details, and the file still has one `settings`. `schemaVersion` becomes 4, with an identity 3 → 4 migration. v1–v3 files import; a v4 file is refused by older apps ("from a newer version"), as before.

**Merge rules for Senior/PWD details.** Order merge is unchanged (upsert by id, newer `updatedAt` wins). Details never change after a sale, so an import **adds** the details of any order this phone has none for, even when the order itself is skipped as not newer. That is how a phone that got a sale by sync can later get its names and IDs from the recording phone's backup. A file never removes or replaces details already on the phone.

**Store settings are written only when a store field changes.** A staff phone renaming itself must not rewrite the shared row. Once synced, that rewrite could undo the owner's newer edit to the business name or tax setting.

**Voids and print status use `update()` of just the changed fields** (`voided`, `voidReason`, `voidedAt`, `printStatus`, `updatedAt`), not a whole-row `put()`. Dexie Cloud merges per field (D47); a test checks the stored change touches only those fields.

**Senior/PWD log on another phone.** `seniorPwdLog(..., thisDeviceId)` marks a row `recordedOn` when the sale is from another phone and this phone has no details for it. The screen shows that text across the Name and ID columns; the CSV puts it in the name column and leaves the ID empty. **[Claude Code: choose] wording:** "Recorded on Ben's phone"; when the staff name already ends in "phone" ("Ana's phone"), it is used as is ("Recorded on Ana's phone"), and a blank name gives "Recorded on another phone".

**Known for M3:** each phone has its own `storeSettings` row today. When a staff phone joins a store, it must drop its own row and use the store's; `getSettings` currently takes the first row.

## D49 — E9 sync spike, M3: Dexie Cloud wired in behind the flag (HANDOFF_E9 §3, §6)
Branch `spike/dexie-cloud`. Database: `https://zjt6tirk4.dexie.cloud` (created by the owner 2026-11-29; URL not secret).

**Switching it on.** `VITE_SYNC_ENABLED=true` plus `VITE_DEXIE_CLOUD_URL` (`src/config/sync.ts`). Locally they live in `.env.development.local` (git-ignored), so only `npm run dev` has sync. `npm run build` and the E2E build stay sync-off. `.env.example` documents both. `openDb()` loads the addon on demand and only when the flag is on, then configures it (`cloudOptions` in `src/data/db.ts`, pinned by a test):
- `nameSuffix: false` (keeps the `talakita` database);
- `requireAuth: false` (the app works signed out);
- `customLoginGui: true` and `socialAuth: false` (TalaKita's own email → code screens);
- `unsyncedTables: LOCAL_ONLY_TABLES`;
- `tryUseServiceWorker: false` (the app's own service worker is kept, and sync runs in the page).

**Checked with the real addon** (Vitest, fake IndexedDB, no network):
- The database keeps its name.
- `deviceSettings`, `beneficiaries` and `meta` are not marked for sync; the six synced tables are.
- A v4 database with sales opens with the addon, records a sale signed out, and reopens without the addon with everything intact. Turning sync on and back off loses nothing.

**Checked in Chrome** (dev server): the existing database opened with its data. Dexie Cloud added its own tables (`realms`, `members`, `roles`, `$syncState`, `$…_mutations`, …) under the same IndexedDB version, and while signed out it recorded no changes.

**Findings that differ from the docs or the handoff (the code wins):**
- **`logout()` clears every table**, the local-only ones included. It keeps only `$jobs` and `$syncState`. It also takes `{ force }` (in the typings, not in the docs). Left alone, signing out would delete Senior/PWD details, this phone's settings and its device id, and the app would fall back to setup. TalaKita's `signOut`:
  1. pushes first;
  2. refuses (answering the addon's logout-confirmation with Cancel) while changes are unsent, so nothing unsynced is ever deleted;
  3. snapshots the local-only tables and puts them back afterwards (`keepPhoneOnlyData`);
  4. keeps a copy of the store settings in `meta`, so the app still knows the business.

  **After sign-out the store's sales and menu are no longer on the phone** (they come back on sign-in). This is a go/no-go point for M6: a shared counter phone shouldn't be signed out casually.
- **Signing in as a different user also calls `logout()`** (clears everything). The UI only offers sign-in when signed out, and our sign-out has already run by then.
- **First sign-in uploads**: the addon moves everything created while signed out into the user's private realm (`modifyLocalObjectsWithNewUserId`). "Create store" then moves every synced row into the new realm. "Join" moves only this phone's own orders, items, day closes and phone-sync row. The store's menu and settings come from the store.
- **Signed out, the app still calls the server.** It makes an initial unauthenticated sync request (schema only; nothing of ours is recorded or sent). Until an origin is whitelisted, that request fails with a CORS error in the console, harmlessly.

**[Claude Code: choose] Roles** are per-member `permissions` on the invite (no CLI role import needed):
- owner = `{ manage: '*' }`;
- staff = add `orders`, `orderItems`, `dayCloses`, `phoneSyncs`, plus update only the void/print fields of `orders` (and `phoneSyncs`).

Staff can't touch `products` or `storeSettings`. Server-side enforcement is to be confirmed live (M5).

**[Claude Code: choose] A joined phone's own menu.** Products made on a staff phone before it joined stay in that phone's private realm and still show there. The join note says the store's menu replaces it; actually hiding or merging them is M4 work, to be decided after seeing it live.

**Store settings row.** `getStoreSettings` prefers the row whose `realmId` is the current store (`meta.storeId`, set by the adapter). It otherwise uses the first row, and signed out the local copy. This is the one place the data layer reads a sharing field.

**Bundle.** With sync off, the addon chunk (234 KB) is not emitted, because the import is guarded by the literal env check. Without that guard the service worker precached it (742 → 513 KiB precache). The FakeAdapter (3.5 KB) ships as a lazy chunk so the E2E suite can drive the sync screens on the production build (`__TALAKITA_FAKE_SYNC__`, set via `addInitScript`).

**Dexie Cloud-specific things used so far (migration checklist):** `dexie-cloud-addon`; `db.cloud.configure / login / logout / sync / currentUser / syncState / userInteraction / invites / events.syncComplete`; tables `realms`, `members`; fields `realmId`, `owner` on synced rows; member `permissions`; `represents` on realms; the `unauthorized` user id.

**Still to verify live (M5):**
- the OTP sign-in end to end;
- staff permissions refused server-side;
- Senior/PWD rows absent from sync requests while signed in;
- `$beneficiaries_mutations` staying empty when signed in;
- invite emails.

## D50 — E9 sync spike: first live run against Dexie Cloud (2026-11-29)
The owner approved allowing `http://localhost:5173` (`npx dexie-cloud whitelist`; it is the only allowed origin). The run used `npm run dev` with sync on, in Chrome, in the existing `talakita` database (1 product, 1 sale). The owner provided the sign-in code; user `jgg.projectbuilds+storeA@gmail.com`.

**Worked live:**
- **Signed out:** the app connects anonymously (WebSocket up) and sends nothing of ours.
- **Sign-in:** OTP sign-in through TalaKita's screens. Dexie Cloud's user id is the email address, lowercased.
- **First sign-in upload:** this phone's menu, sale and store settings went to the user's private realm; no changes were left pending.
- **"Create store":** made a realm and moved the data into it. The owner screen and upload summary showed as designed.
- **Senior/PWD privacy:**
  - A Senior sale with a test name and ID, recorded while signed in, reached the cloud. The name and ID were in none of the sync requests: a fetch spy on every request to the database found the table name only in the schema description, marked not for sync.
  - `$beneficiaries_mutations` stayed at 0.
  - `npx dexie-cloud export` held realms, members, orders, orderItems, products, storeSettings and phoneSyncs, with no beneficiaries and neither the name nor the ID.

**Found and fixed:**
- **Sync loop.** Writing this phone's `phoneSyncs` row after every finished sync is itself a change, so it synced again: one round trip every ~12 s, all day. The row is now written at most every 5 minutes (`RECORD_SYNC_EVERY_MS`), well inside the 15-minute freshness rule; the screen still shows the exact time. Re-measured: no writes for 20 s while in sync.
- **The code is 8 letters and digits** (e.g. `AB12CD34`), not 6 digits. The screen no longer says "6-digit" and no longer asks for a number pad (`inputMode="numeric"` would have made the letters impossible to type on a phone). It now uses `autoCapitalize="characters"`.

**Noted for M4:**
- **"Last synced" stops advancing while idle.** While connected and in sync with nothing to send, no sync completes, so the time stays at the last real sync. The status chip should treat "connected and in sync" as current.
- **Missed whitelisting fails only in the console.** Before an origin is whitelisted, every sync fails with a CORS error, and the app only shows "Sync stopped". The detail sheet should say "This address isn't allowed for cloud sync" for that case.

**Still to verify live (M5):**
- a second phone: invite email, accept, staff permissions refused server-side;
- sign-out on a real device;
- long-offline behaviour.

## D51 — E9 sync spike, M4: syncing into the store, sign-out keeps data, status and coverage (HANDOFF_E9 §6–7, §9.2)
Branch `spike/dexie-cloud`.

**New records go into the store.** Live, a sale recorded after "Create store" landed in the owner's private realm, where other phones never see it: Dexie Cloud files any record without a `realmId` there. The adapter now hooks the synced tables:
- **creating:** the current store's `realmId` (owners: every table; staff: only the tables they may add to, so a staff phone's custom product stays private instead of being refused by the server);
- **updating:** a whole-object `put()` without `realmId` (backup import, settings save) keeps the one the record had.

Checked live: a new sale got the store's realm, so the hook runs before Dexie Cloud's own realm setter.

**Claiming.** After sign-in, when the store is found, and after each finished sync, this phone's records that are still outside the store move in: those made signed out, or before joining. Owners claim everything; staff only their own sales, their items, day closes and phone-sync row. Checked live: the sale misfiled earlier moved into the store by itself.

**Sign-out keeps everything (HANDOFF_E9 §6.1).** Dexie Cloud's `logout()` clears every table (D49).
- `keepLocalData` snapshots all tables and, only if the logout really cleared them, puts everything back and notes `signedOutAt`. A refused sign-out (unsent changes) writes nothing, because old copies must never undo newer changes.
- Before the next sign-in, `dropSignedOutCopies` removes the store copies kept at sign-out; they come back from the cloud. Otherwise the sign-in upload, which resends every local record the server doesn't know as a whole object (`listSyncifiedChanges`), could overwrite newer edits from other phones (e.g. un-void a sale). It keeps what was made or changed while signed out.
- A logout that signs out and then fails its follow-up pull (offline) counts as signed out.

**Status chip (HANDOFF_E9 §7).** Shown at the top of every screen while signed in:
- "Synced · 2 min ago" (or just "Synced" while connected live);
- "Syncing…";
- "Offline · 5 sales waiting to sync";
- "Sync error · tap for details".

Tapping it opens a sheet with status, waiting count, store, account, Sync now and a link to Cloud sync settings. The waiting count is `pendingCount`: this phone's sales changed since its last finished sync. A fetch that fails while online reads "Can't reach the sync server… this web address may not be allowed", the live whitelisting case from D50.

**Coverage line in Reports.** Under each period's summary while in a store: "All phones synced", or one line per phone behind ("Ben's phone last synced yesterday 6:12 PM") plus "These totals may be missing their latest sales" (`syncCoverage`, D47). A phone that never synced to the store isn't listed (known limit).

**[Claude Code: choose] Backup reminder when signed in:** "Cloud sync is on. A file backup is still recommended monthly." The interval is 30 days (`BACKUP_REMINDER_DAYS_SYNCED`) instead of 7, because the sales are also in the cloud.

**FakeAdapter now syncs data**, for the E2E suite:
- `FakeCloud` keeps each store's records (newer `updatedAt` wins) and refuses staff writes to the menu or settings, or edits of saved orders beyond void and print.
- It logs every push, so tests can check what left the phone.
- It is clock-independent: it remembers each record's last sent or received version, so a wrong phone clock can't hide changes.
- In E2E the cloud lives in the test process and every phone reaches it through `exposeFunction` (`fake-bridge.ts`), so two browser contexts share a store. The adapter polls every second while signed in.

**Tests added:**
- **unit:** two phones through the FakeCloud with real databases: menu and sales to the second phone, both offline then identical totals, void and price edit travel, staff menu edit refused, no duplicates after re-sign-in, no Senior/PWD data in any push. Also the adapter hooks and claiming.
- **E2E:**
  - second phone gets the menu and the sales;
  - "Recorded on Ana's phone" in the log there;
  - names never pushed;
  - staff sale and void reach the owner;
  - "All phones synced";
  - chip offline → "1 sale waiting to sync" → synced, with the sale saved offline.

**Gates:** lint, typecheck, 849 unit tests (`src/sync` branches 92%), 166 E2E on Pixel 7 and iPhone 14 (2 expected iPhone skips).

## D52 — E9 sync spike, M5: live tests, real-phone preview, manual checklist (HANDOFF_E9 §7, §9.2)
Branch `spike/dexie-cloud`.

**`@sync-live` suite** (`npm run e2e:live`, `playwright.live.config.ts`, `e2e/live/`). Never in CI; excluded from the normal config by `testIgnore`.
- **How it runs:** against the dev server with sync on (`.env.development.local`) at `http://localhost:5173`, an allowed origin.
- **Sign-in:** demo users `owner@demo.local` and `staff@demo.local` (imported with the owner's approval from `e2e/live/demo-users.json`), so no emails or codes are needed.
- **Covered, on the real service:**
  - owner phone with a seeded Senior sale;
  - staff phone joins and receives the menu and the sales;
  - staff sale, a staff void of an owner sale, and an owner sale give identical Reports summaries on both phones;
  - a staff price change doesn't reach the owner, and the store's price comes back on the staff phone too (the service undoes it);
  - no request from either phone contains the Senior/PWD name or ID;
  - sign-out keeps all of the staff phone's sales.
- **Run time:** passes in ~12 s.

**Findings from the live runs:**
- **Deleting a store didn't take.** `db.realms.delete()` reached the server and was accepted with no rejection, yet the realm came back on the next pull. Dexie Cloud seems to keep a realm that still has members (including the owner's own automatic `mmb-owner-…` row). Ask Dexie support for the supported way.
- **Deleting a store removes its data from every phone.** In an earlier run, phone A put its records into a leftover store; when the test deleted that store, A's menu vanished. So "delete store" must never be a casual button.
- **The live suite reuses one persistent store** (`ensureStore`, `acceptInvites`) and compares the two phones with each other instead of fixed counts. The create, invite and join screens themselves were driven live in an earlier run of the same suite.
- **A staff phone holds one store.** The adapter shows the first store by name, so a staff user already in a store sees no further invitations. Fine for the spike; multi-store staff would need a store picker.
- **CSP.** The production build's `connect-src 'self'` would block all sync. With sync on, `vite.config.ts` adds exactly the configured database (`https://…dexie.cloud` and `wss://…dexie.cloud`). Sync-off builds keep `connect-src 'self'`; both checked in the built `index.html`.

**[Claude Code: choose → owner approved] Real-phone preview = a Cloudflare quick tunnel** from the owner's PC (no account).
- **Build and serve:** `npm run spike:build` (mode `spike`, `.env.spike.local` git-ignored, output `dist-spike/`), then `npm run spike:serve` on :4174.
- **Tunnel:** `npx cloudflared tunnel --url http://localhost:4174`.
- **Why not GitHub Pages:** a Pages subpath would share the live app's origin, storage and service worker (D46).
- **The address changes every time the tunnel restarts.** Each new address must be whitelisted (`npx dexie-cloud whitelist <url>`), and the preview works only while the PC and both terminals run. `preview.allowedHosts` accepts `.trycloudflare.com`.
- **Checked:** the preview loads over HTTPS with its service worker, loads the addon, and completes its first sync with the database (`remoteDbId zjt6tirk4`). This run's address was `https://gabriel-deck-excited-evaluate.trycloudflare.com` (whitelisted 2026-11-29).

**Manual checklist:** `docs/E9_manual_test.md` (HANDOFF_E9 §9.2 steps 1–8, joining steps and extra checks), for the owner's two-phone run.

**Allowed origins now:** `http://localhost:5173` and this run's tunnel address. Remove the latter when done (`npx dexie-cloud whitelist -D <url>`).

## D53 — E9 sync spike, M6: report and recommendation (HANDOFF_E9 §8, §10)
Report: `docs/E9_spike_report.md`. **Recommendation: GO, conditionally.** Keep Dexie Cloud for a small opt-in beta; no move to Supabase. The conditions are:
- the owner's real-phone run;
- three questions to Dexie support (shared login, deleting a store, automating evaluation → production seats);
- staff screens without menu editing;
- invite-only sign-up;
- no "delete store" button;
- a stable HTTPS address;
- keep the file backup.

**Answers to §8** are in the report. Summary:
1. **UUID keys:** our UUIDs work as they are.
2. **Local-only tables:** `unsyncedTables`; Senior/PWD details were proven absent live (request capture, change log, server export).
3. **Owner-only menu:** yes, via member permissions; the live service undid a staff price change.
4. **Offline for days:** documented as months; real-phone check pending.
5. **Export:** yes, `npx dexie-cloud export`.
6. **Shared login:** the terms are silent; ask support.
7. **Limits:** none hit. Pro €0.12 per user per month (€3 per 25 seats). New users are *evaluation* users and stop syncing after 30 active days unless upgraded to production seats.
8. **iPhone:** WebKit E2E passes; periodic background sync is Chromium-only; Safari storage eviction for sites not on the Home Screen; real iPhone pending.

**Pricing re-checked 2026-11-29** (dexie.org/pricing); this replaces the "inconsistent page" note in D47.
- **Free:** 3 production seats, 10 connections, 50 syncs per 5 minutes per user, 25 MB object and 75 MB blob storage.
- **Pro:** €3/month per 25 seats, 1 GB object storage per 25 seats.
- **On-prem:** €3,495 / €7,995 one-time.
- **Cancelling:** data stays exportable for 30 days.

Seats are counted per database (all stores together), one per signed-in email whatever its role; demo and evaluation users don't take seats.

**Cost** (1 owner + 2 staff per store):
- 1 store: free at first;
- 10 stores: €6/month;
- 50 stores: €18/month;
- with a shared login per store (if allowed): about a third of that.

## D54 — v4 Grumpy's refactor, T0: spec files and the trace script (SPEC_v4 §0)
Branch `v4/grumpys`, cut from `spike/dexie-cloud`: the spec treats E9 as in place; open question Q7 confirms or changes this at Gate 1. Nothing goes to `main` without the owner's approval.

**Files:**
- **Owner's sources:** `docs/SPEC_v4_Grumpys.md` (verbatim) and `specs/v4/seed-menu-v4.json`.
- **Rules:** `specs/constitution.md`.
- **Per feature:** `specs/v4/F1…F7/spec.md` (requirements word for word; each spec adds "Notes (Claude Code)" and a changelog).
- **Planning:** `overview.md` (intro, workflow, differences from the source, open questions Q1–Q10), `design.md`, `tasks.md`.
- **Generated:** `traceability.md`.

**`npm run trace`** (`scripts/trace.ts`, run directly by Node 24; tests in `tests/trace.test.ts`):
- **Requirements:** every `- **Fn-nn MUST|SHOULD|MAY**` line in `specs/v4/**/spec.md`; there are 56 MUSTs.
- **Coverage:** a test covers a requirement when its title starts with the ID in brackets (`[F4-03]`, `[F4-03][F5-01]` or `[F4-03, F5-01]`), in `src/**/*.test.ts(x)`, `tests/**/*.test.ts` or `e2e/**/*.spec.ts`.
- **Exit 1** if a MUST has no test, a test names an unknown ID, or an ID is defined twice.
- **`--write`** regenerates `traceability.md`.
- **[Claude Code: choose] CI:** trace joins CI in T14. Until the features exist most MUSTs have no test, so every push would fail.

**Conflicts found and raised as open questions** (overview Q7–Q10, with defaults):
- **Q7: E9 is not on `main`.** Default: build on top of E9; Dexie/backup schema becomes **v5**, since E9 already uses v4.
- **Q8: the Quesadilla's seed key differs** between today's phones (`seed/quesadilla`) and the new file (`seed/cheese-beef-quesadilla`). Default: change the new file's key, so it isn't duplicated.
- **Q9: "No setup screens" needs defaults.** Default: phone name "Main phone", tax type "Not sure yet", tax base Gross. The single business name is replaced by each business's full name.
- **Q10: handmade products on upgrade** become Food Stall-only, as F6-02 says.

GitLab in the source spec means GitHub (D11). Constitution rule 4 (unpaid orders editable) replaces CLAUDE.md's "orders are append-only" for unpaid orders; CLAUDE.md changes when T6 lands.

## D55 — v4 Gate 1 answers (2026-12-04)
The owner answered all ten open questions in `specs/v4/overview.md`; every answer matched the proposed default:
- **Menu (Q1–Q3, Q5, Q6):**
  - Non Coffee 700mL +₱36;
  - Matcha ₱74 base, no add-on;
  - Lemon Plain / Flavored (+₱20);
  - no breakfast add-ons for now;
  - Lemonade 700mL only, Ice Scramble 500/700mL (+₱10).
- **Q4:** separate cash boxes, so day close is per business.
- **Q7:** build on top of E9; Dexie/backup schema **v5**; merge to `main` only with the owner's approval (T14).
- **Q8:** the Quesadilla key in `specs/v4/seed-menu-v4.json` is changed to `seed/quesadilla`, to match phones; name and price unchanged.
- **Q9:** no setup screens; defaults phone name "Main phone", tax type "Not sure yet", tax base Gross.
- **Q10:** handmade products on an upgraded phone become Food Stall-only.

Specs updated with v4.1 changelog lines: overview, F2, F6, F7, design.

## D56 — v4 T1: schema v5, migrations, backups v1–v4, seed loader (F6-01..04, F2-03, F2-04, F7-05)
Branch `v4/grumpys`.

**Dexie and backup schema v5.**
- **New tables:** `businesses` (synced) and `paymentGroups` (synced, indexed by business and `paidAt`).
- **New indexes:** `products.templateKey`, `orders.businessId` / `paymentStatus` / `paidAt`, `dayCloses.businessId`.
- **New fields** (types in `src/domain/types.ts`):
  - products: `perBusiness` and `icon`;
  - orders: `businessId`, `customerLabel`, `paymentStatus`, `paidAt`, `paymentGroupId`, `changeCentavos`;
  - order items: `removed`;
  - day closes: `businessId`;
  - device settings: `lastBusinessId` and `tipsShown`.
- **Synced tables:** both new tables join `SYNCED_TABLES`, and the "every table synced or local-only" test covers them.

**One migration rule for phones and backups** (`upgradeProductToV5`, `upgradeOrderToV5`):
- old products → sold at the stall at their old price, not at Grumpy's;
- old orders → stall, paid, `paidAt = createdAt`, no customer;
- old day closes → stall.

The Dexie upgrade also sets `lastBusinessId = 'stall'` (the phone was used for the stall) and then runs the seed. Product `updatedAt` is left alone, so products the seller edited still count as edited.

**Seed** (`src/domain/seed.ts`, `src/data/seed.ts`; the bundled `src/seed/seed-menu-v4.json` must equal `specs/v4/seed-menu-v4.json`, checked by a test):
- **Validation:** `parseSeedMenu` validates the file and turns pesos into centavos. Option presets resolve to stable ids (`<key>#<preset>/<option>`).
- **Planning:** `planSeed` adds missing products with ids derived from the key (`seed-<key>`, the same on every phone, so two phones seeding offline don't duplicate). It matches existing products by `templateKey` and never touches a product the seller edited (`updatedAt > createdAt`), hid, or made unavailable somewhere. Matched, unedited products only gain the seed's icon and a confirmed price.
- **Categories:** business categories keep the seed order, plus any category a product sold there uses (e.g. a handmade "Snacks").
- **Idempotent:** planning again after applying gives an empty plan.

**[Claude Code: choose] Sequencing** (specs/v4/tasks.md v4.1; spec changed before code):
- `Product.priceCentavos` stays as a temporary mirror of the price at the first available business, so today's editor, cart and order screen keep working; T5 removes it.
- New orders and closes default to the stall, and orders to paid, until T3 (switcher) and T7 (pay later).
- A fresh install is seeded at first launch in T3 (businesses) and T13 (products, with onboarding removed). Until then the seed runs in the upgrade of existing phones.

**Backups:**
- A v5 file adds `businesses` and `paymentGroups` (menu files carry businesses but no payment groups).
- v1–v4 files upgrade in memory through the same rules.
- Soft-removed items don't count in the totals check.
- Damaged v5 records are refused before anything is written.

**Traceability:** 12 / 56 MUSTs have tests. F1-01, F2-01, F2-02, F2-05 and F2-11 so far have only data and domain tests; their screen tests come with T2–T5.

**Gates:** lint, typecheck, 883 unit tests (coverage bars met), 166 E2E on both phones (2 expected skips).

## D57 — v4 T2: per-business catalog rules (F2-01, F2-02, F2-05, F2-07, F2-11)
`src/domain/catalog.ts`, pure:
- **`isOnMenu` / `menuFor`:** a product is on a business's menu only if it isn't hidden overall and is available there. Order: the business's category order (categories it doesn't list come last), then `sortOrder`, then name.
- **`menuCategories`:** the tabs after "All": the business's categories that have a product, then any others.
- **`unitPrice` / `priceRangeAt`:** the business's base price plus the shared option deltas; a product not sold at a business has no price there (`CatalogError`). They reuse the existing option rules with the business price swapped in.
- **`menuName` / `displayName`:** a name clashing with another product of a different category on the same menu gets the category: "Dark Choco (Milk Tea) – 500mL". Matching ignores case and extra spaces; two of the same name in the same category keep the plain name.
- **`setOffer`:** changes availability or price at one business only. Selling somewhere new needs a price there. It keeps the temporary single-price mirror in step (removed in T5).

**Tests:** built from the spec's worked examples 1 and 2 and the real seed menus. The test file was run without the module first, and failed.

**Not wired into the screens yet:** the order screen, cart and editor switch to these in T3–T5. E2E wasn't re-run, since no app code path changed.

## D58 — v4 T3: business switcher, last used business, cart guard, business tags (F1-01..06)
Branch `v4/grumpys`.

**Fresh installs** get the two businesses when the database is created (Dexie `populate`). Products for a fresh install still come in T13.

**Current business** (`resolveBusinessId`, domain; `useCurrentBusiness`, UI):
- **Default:** the last used (`DeviceSettings.lastBusinessId`, phone-only).
- **[Claude Code: choose] If that's unknown:** the first business in switcher order that has a menu, then Grumpy's. A phone whose products are all Food Stall (an upgraded phone, a menu imported during setup, the E2E test menus) therefore opens on the Food Stall.
- **Saving:** switching saves `lastBusinessId`.
- **Bug fixed:** saving settings rebuilt the phone's settings row and would have dropped `lastBusinessId` and `tipsShown`; it now merges.

**Order screen:**
- **Switcher:** a "Business" group of buttons at the top (`aria-pressed`). The active one is filled with its colour with a white label; the other is outlined in its colour.
- **The menu shown** is `pricedMenu(products, business)`: on that business's menu, carrying its base price and menu name ("Dark Choco (Milk Tea)"), so the existing cart and option sheet price and name lines for the right business without changes. The category tabs are `menuCategories`.
- **[Claude Code: choose] Unlisted categories** (on a product but not in the business's list) come after the listed ones, in the order they first appear, as menus were ordered before v4. Changed during T3 after an E2E test caught alphabetical ordering.
- **Cart guard:** switching with items asks "Clear cart and switch to Food Stall?" with **Keep cart** / **Clear & switch**; a cart never mixes businesses.
- **Custom items saved to products** are sold at the current business.

**Saved orders:**
- Checkout saves the sale with the current business.
- The slip and History rows show a coloured business tag.
- Unpaid rows (T8) and reports (T10) add the tag when those screens are built. F1-06 is fully done only then.

**Tests:**
- **Domain/data:** current business, priced menu, populated businesses, last used kept on settings save, sale business.
- **E2E** (`e2e/specs/business/switcher.spec.ts`, real menus via `REAL_MENU`): switcher and colours, menu/prices/categories swap without navigation, reopen on last used, cart guard both ways, business on slip and History.
- **E2E seeding:** each business's categories now match the test's own menu (`businessesFor`), and `seedApp({ business })` picks the starting business.
- **Updated test:** a pre-v4 test's tab order changed to the v4 rule (the Food Stall lists its seed categories first).

**Gates:** lint, typecheck, 914 unit tests, 176 E2E on both phones (2 expected skips).

## D59 — v4 T4: All tab, icons, "from" prices, search (F2-05, F2-06, F2-10)
Branch `v4/grumpys`.

**Order screen:**
- **[Claude Code: choose] Tabs:** an **All** tab first, selected by default and after switching business, then the business's categories that have products. A business with one category shows no tabs.
- **Tiles:** the product's emoji icon (hidden from screen readers), its menu name, and `tilePrice`: "from ₱69.00" for any product with options, even when every option costs the same (e.g. Chicken Poppers' flavors), since there's a choice to make.
- **Search:** filters the current business's menu by name, ignoring case and accents (`searchMenu`: "pina" finds "Piña Colada"). Results cover every category; the tabs hide while searching. "Nothing on the menu matches …" when empty. Switching business clears the search.

**Two real bugs found by flaky E2E runs, fixed:**
- **Menu flash.** While the current business was still loading, the grid showed every product of both businesses and then the business's menu, so tiles moved under the finger. The grid now shows nothing until the business is known.
- **Sale saved under the wrong business.** Checkout's Save could run before the current business had loaded, so the sale was saved under the default business (Food Stall). Save now waits until the business is known. The data layer's default (stall) remains only for non-screen callers.

**Tests:**
- **Domain:** search with accents, case and the other business's items; the tile price rule.
- **E2E** (`e2e/specs/orders/menu.spec.ts`, real menus): All tab and tabs per business, icons and "from" prices with disambiguated names, search on the current business only.
- **Updated tests:** six existing tab-list assertions gained "All". The starter-menu test opens its category before counting "Check price" dots.

**Gates:** lint, typecheck, 916 unit tests, 182 E2E on both phones (2 expected skips); the switcher spec ran 20/20 on iPhone after the Save fix.

**Trace script fix (after T4):**
- **The bug:** `npm run trace` ended a test title at any quote mark, so titles with quotes inside (`'[F2-06] … "from" …'`) were not counted. It now reads to the title's own closing quote; tested.
- **Effect:** coverage 19 / 56 (F2-06 now counted).

## D60 — v4 T5: per-business product editor; the single stored price is gone (F2-08, F2-09, F2-11, F1-07)
Branch `v4/grumpys`.

**No single stored price.**
- `Product.priceCentavos` is removed. The v5 migration (phones and backups) drops the old field after copying it into `perBusiness.stall`.
- The cart, option sheet and price range work on `PricedProduct` (`Product & { priceCentavos }`): a product as one business sells it, from `pricedMenu`.
- **Helpers:** `basePrice` (the price where first sold, or at a given business), `withPrice` (reprice at one business or everywhere it's sold), `priceSummary` (products list: "₱89.00", or "Grumpy's ₱45.00 · Food Stall ₱50.00"). In the data layer, `repriceProduct`.

**Creating and editing:**
- `createProduct` takes `offers` (per business, at least one available), or the single-business shorthand `priceCentavos` + `businessId` that templates, CSV import and custom items keep using.
- `editProduct` takes `perBusiness` and `icon`; an empty icon removes it, and changing a price confirms it.
- CSV import prices apply to the current business when given.

**[Claude Code: choose] Product form:**
- **Fields:** name, category (pick or type new), icon (optional, up to 8 characters), then "Where it's sold" with a "Sold at <label>?" tick per business. Each ticked business shows "Price at <label> (₱)".
- **Adding:** opens with the current business ticked (F2-09).
- **Unticking** a business it was sold at keeps that price with `available: false` (F2-11), so ticking it again restores the old price.
- **Messages:** "Tick at least one business that sells it." and "Enter the price at <label>, like 120 or 35.50."

**New categories:**
- A category typed for a product joins the end of the category list of each business that sells it (`businessesNeedingCategory`). This runs on add, bulk add, edit, CSV import and first-run seeding.

**Settings → Businesses (F1-07, SHOULD):**
- Each business has label, full name and colour (colour picker, stored as #RRGGBB), with a live preview tag.
- `editBusiness` refuses blanks, overlong text and bad colours. Adding or removing businesses stays out of scope.

**Tests:**
- **Domain:** offers, at least one business, price confirms, icon; price summary, base price, repricing; categories follow products; business editing.
- **Data:** a new category joins only the businesses that sell it; business edits saved.
- **E2E** (`e2e/specs/products/per-business.spec.ts`, real menus): a product for both businesses at two prices shows on each; current business ticked when adding, at least one business, price per business, new category tab; unticking hides at one business only; renaming the Food Stall and recolouring it shows on the switcher.
- **Updated tests:** older tests now reprice with `repriceProduct` and read `basePrice`. One setup test expects the new per-business price message.

**Gates:** lint, typecheck, 924 unit tests, 190 E2E on both phones (2 expected skips).

## D61 — v4 T6: pay-later rules in the domain (F4-02, F4-04, F4-05, F4-07, F4-08, F4-10, F4-12)

New module `src/domain/payment.ts`, pure, with tests in `payment.test.ts`. No screens yet (Pay later is T7, the Unpaid list T8).

**Paying:**
- `markPaid` sets `paymentStatus: 'paid'`, `paidAt = now` (today, even for an older order) and, if cash was entered, cash and change. Cash below the total is refused ("Cash is ₱0.01 short."), as are paid and voided orders.
- `payGroup` makes **one payment group per business** (F4-12), in the order the businesses first appear. Each order gets `paymentGroupId` and `paidAt`; cash and change live only on the group (F4-05).
- **[Claude Code: choose] One cash amount over several businesses:** each business gets exactly its total; the last business gets the rest, so all the change sits with it. Each cash box's count then matches its own sales. Cash can also be given per business.

**Editing an unpaid order (F4-06, F4-07):**
- `applyEdit` takes the new lines. A line with `itemId` keeps the saved item at its saved price; only quantity and Senior/PWD can change. Lines without one are added after the highest line number.
- Items left out are soft-removed (`removed: true`) and skipped in totals. Totals are recomputed with `computeOrder`.
- `createdAt` stays and `updatedAt` is now. It returns only the changed items, ready for field-level writes (F4-07 note).
- Emptying an order is refused ("Void the order instead"). Paid and voided orders are refused (F4-08).
- `changeCustomer` trims and collapses spaces, requires a name, and refuses paid orders.

**The order rules (constitution rule 4) as predicates:**
- **`isAllowedOrderChange`:**
  - A paid or voided order still only takes void and print changes.
  - An unpaid order may also change totals, customer, Senior/PWD details and the payment fields.
  - No order ever changes business, `createdAt`, device or staff. A paid order never goes back to unpaid.
- **`isAllowedItemChange(before, after, orderIsOpen)`:**
  - Items of an unpaid order may change or be soft-removed, but stay on their order and never come back once removed.
  - `planImport` decides "open" from this phone's copy of the order.
- CLAUDE.md's "Orders are append-only" rule was rewritten to match.

**Unpaid list:**
- `groupUnpaid` groups by trimmed, lower-cased label. It shows the most recent spelling, totals, oldest order first and oldest group first, and filters by business.
- **[Claude Code: choose] Age labels count Manila days:** same day "N min" / "N hrs", previous day "yesterday" (even under 24 hours), then "N days". The F4 spec note was updated first (v4.1).

**Gates:** lint, typecheck, 942 unit tests (payment.ts 99% lines), 190 E2E on both phones (2 expected skips).

## D62 — v4 T7: Review, Paid sheet, Pay later, confirmation, PAID/UNPAID slip (F3-01..09)

**Review replaces Checkout (F3-01, F3-02):**
- The cart bar says "Review ›" and opens `#/review` (was `#/checkout`).
- Review shows the business tag, the lines with the same +/−/remove, Senior/PWD (rules and phone-only details unchanged), totals, and an optional **Customer** field with suggestions.
- At the bottom are **Pay later** and **Paid ₱…**.

**Paid (F3-04, F3-05):**
- A payment sheet with the amount due, chips (Exact, ₱100, ₱200, ₱500, ₱1000), the cash field, live change and **Done**.
- Cash is optional. Cash below the total shows "Short by ₱…" and disables Done.
- **[Claude Code: choose]** Chips below the amount due are disabled rather than hidden, so the row never jumps.
- **[Claude Code: choose]** The sheet focuses the chips, not the cash field, so the phone keyboard doesn't cover Done on the 4-tap path.
- `createOrder` now stores `changeCentavos` with the cash. A customer typed on Review is kept on paid orders too.

**Pay later (F3-06):**
- With a customer typed on Review, Pay later saves at once.
- Without one, the "Who will pay later?" sheet opens with the field focused and recent customers as chips. **Save unpaid** stays disabled until there's a name.
- The order saves unpaid, with no cash and no `paidAt`. The domain refuses a pay-later order without a customer.

**Customer suggestions (F3-03):** `customerSuggestions` (domain) over `recentCustomers` (orders of the last 30 days, any business, synced ones included). Most recent first, one per name in its latest spelling, matching anywhere in the name, ignoring case.

**After saving (F3-07):**
- The cart clears and the app returns to the grid on the same business. A note shows "Saved · Paid · Change ₱62.00", "Saved · Paid · ₱109.00" or "Saved · Unpaid · Ate Joy · ₱238.00", with a **View slip** link.
- **[Claude Code: choose]** The note stays until the next item is tapped or it is closed (✕), instead of disappearing on a timer, so View slip can't vanish before it's tapped. It lives in the cart state and is not stored.

**Tap counts (F3-08):**
- A paid sale is item → Review → Paid → Done (4).
- Pay later with a suggestion is item → Review → Pay later → suggestion → Save unpaid (5).
- E2E counts both. The old "3 taps" smoke test now counts 4.

**Slip (F3-09):**
- The heading is the business's full name, from Settings → Businesses, instead of the business name from setup.
- It shows "Customer: …" when there is one, and PAID or UNPAID in large letters, on screen and in the text slip.
- Removed items (F4-07) are left off.

**Deferred:** the "Unpaid badge shows 1" step of the F3-06 scenario comes with the Unpaid tab in T8.

**Tests:**
- Domain: Paid/Pay later saving, the confirmation text, suggestions, the slip status.
- Data: a pay-later sale is stored; suggestions.
- Store: the confirmation note and the customer field persist correctly.
- E2E (`e2e/specs/orders/pay-later.spec.ts`, real menus): Review contents; ₱200 with ₱62.00 change and short cash blocked; Exact; no cash; Pay later with the prompt, the business kept and an UNPAID slip; customer typed on Review; suggestions; tap counts.
- Older E2E: the page object `CheckoutPage` became `ReviewPage`. Specs open the slip from the confirmation. One slip assertion now expects the business's full name.

**Gates:** lint, typecheck, 950 unit tests, 204 E2E on both phones (2 expected skips). Checked visually in the preview at phone size.

## D63 — v4 T8: the Unpaid tab, paying, edit mode, void, change customer, copy summary (F4-01..12)

**Unpaid tab (F4-01, F4-02, F4-03):**
- The tab sits second in the bottom nav (Order · Unpaid · History · Reports · Products · Settings).
- Its red badge counts unpaid, non-voided orders of both businesses, from the `paymentStatus` index. It is hidden at 0.
- **[Claude Code: choose]** The count is the link's description (`aria-describedby`), not part of its name, so the tab stays "Unpaid".
- The list shows customer groups (`groupUnpaid`), oldest first, with total, "N orders · age" and Pay all.
- Order rows show the business tag, time ("Dec 4 · 09:12" when not today), items and amount.
- Filter chips: All | Grumpy's | Food Stall.

**Order actions:**
- Tapping a row opens the order at `#/unpaid/<id>`, a new route so Back returns to Unpaid even after the order is paid. An unpaid order shows **Mark paid**, **Edit order**, **Change customer** and **Void order…**.
- A paid order shows only Void (F4-08).
- History marks orders still unpaid with an "Unpaid · Ate Joy" tag.

**Paying (F4-04, F4-05, F4-12):**
- The F3-04 payment sheet is now a shared component, `PaymentSheet`.
- Mark paid uses `markOrderPaid`.
- Pay all uses `payOrders`: one payment group per business, lists each business with its subtotal, and takes one cash amount (the split is D61).
- **[Claude Code: choose]** Under a business filter, Pay all pays only that business's orders of the customer.
- A slip paid with others says "Paid together with N other order(s)" and shows the group's cash and change.

**Edit mode (F4-06, F4-07):**
- Edit order puts the order's lines into the cart (`cartFromItems`, keyed by item id) on the order's business and opens the order screen.
- **[Claude Code: choose]** The banner "Editing Ate Joy's order · ₱… · Cancel" shows the live total. The switcher is locked to the order's business. Edit mode survives a reload.
- If the cart already holds a new order, the app asks "Clear the cart and edit this order?"
- Review in edit mode has **Save changes** and no customer field or Pay buttons. `saveOrderEdit` → `applyEdit`: kept items are updated, new ones added, left-out ones soft-removed. Totals are recomputed, and Senior/PWD details are replaced in the local table.
- With every line removed, Review says "Nothing left on this order." and offers **Void order…** (F4-07).
- Cancel leaves edit mode without saving.

**Writes:** every order change now goes through `writeOrderChange`, which writes only the fields that differ, using `update()` (a removed field becomes undefined, which deletes it). This replaces the fixed void/print field list. Items use the same field diff.

**Void (F4-09):** unpaid orders get the quick picks "Cancelled", "Mistake", "Customer didn't pay".

**Change customer (F4-10):** a sheet with the name, recent-customer suggestions and Save. The list regroups at once.

**Copy summary (F4-11, SHOULD):**
- `unpaidSummary` gives the customer, total, and each order with business, time, items and amount.
- A long-press on the name opens it. **[Claude Code: choose]** A tap opens it too, so it's reachable without a long-press.
- Copy uses the clipboard. Where that's blocked, the text is selected to copy by hand.

**For T12 (sync):** staff phones now change more order fields: payment, customer, totals, and item rows. The Dexie Cloud member permissions in the E9 live helper (`update: orders: [void and print fields]`) must be widened when T12 lands.

**Tests:**
- Domain: edit cart round trip, copy summary text, paid-together slip.
- Data (`payments.test.ts`): count/list, mark paid, pay all per business, change customer, save changes with soft-removes and local details.
- Store: edit mode and its reload.
- E2E (`e2e/specs/unpaid/unpaid.spec.ts`, real menus, clock fixed at noon Manila): badge and groups; filters; mark paid; pay all across businesses and paid together; the F4-06 example (Okinawa + Beef Tapa = ₱178.00); Senior/PWD and removal, then emptying offers Void with the new picks; Cancel; paid orders locked; void with "Customer didn't pay"; change customer regroups; Copy summary; no badge at 0.

**Gates:** lint, typecheck, 969 unit tests, 228 E2E on both phones (2 expected skips). Checked in the preview at phone size: list, slip actions, edit banner. That check fixed two layout problems: the group header, and the row amounts.

## D64 — v4.2: both menus on a fresh phone with no download or import (owner request before Gate 2)

**Change:** first-launch product seeding moved forward from T13 (tasks.md v4.2; F2 spec note).
- **`completeSetup`** saves the settings and runs `seedMenus` in one transaction, so a phone is never set up without its menus. Setup calls it on **Start selling**.
- **`restoreFromFile`** also runs `seedMenus` after merging the backup, adding whatever of the two menus the backup lacked.
- **Setup lost its products step.** The starter-menu picker, Start blank and the product form are gone, leaving 5 steps instead of 6. The main-phone question says the menus are ready and still offers "Import menu from main phone" on a second phone.

**[Claude Code: choose] Why not seed when the database is created:** a restored older backup holds the stall products under its own ids. The seed loader avoids duplicates by `templateKey`, but merging the backup matches by id, so seeding first would have duplicated them. Seeding after setup or restore always goes through `templateKey` matching.

**Still in T13:** the rest of F7-01 (no setup screens at all, with defaults), F7-02 (removing the template files and "Add from template"), and the F7-06 tips.

**Gate 2 preview:** now uses the normal build (sync off, no whitelisting of the tunnel address), and needs no setup page.

**Tests:**
- Data: setup seeds both menus with confirmed prices; restoring an older backup adds Grumpy's and keeps each stall product once.
- E2E (`seed-menu.spec.ts` rewritten): after setup both menus are there, with no Check price, after a reload too; a restore during setup keeps each stall product once.
- Updated: the setup page object (5 steps) and setup spec. The template test now seeds the template's products directly. The second-phone menu imports happen on the main-phone question, then switch to the Food Stall. Restore comparisons leave out the seeded products.

**Gates:** lint, typecheck, 971 unit tests, 220 E2E on both phones (2 expected skips).

## D65 — v4 T9: Gate 2 passed

The owner checked T7 (order taking) and T8 (Unpaid) on a real phone, on the temporary HTTPS preview of the normal build (checklist: `docs/GATE2_checklist.md`, with the v4.2 menu seeding), and approved on 2026-12-05. The preview server and tunnel were stopped afterwards.

## D66 — v4 T10: Sold / Collected / Unpaid, combined tax, a close per business (F5-01..06)

**Domain:**
- `moneyFlow(orders, range, businessId?)` computes Sold (created in the period, paid or not), Collected (paid in the period, whenever created; a group payment counts each order once) and Unpaid now (any date). `moneyFlowByBusiness` gives one row per business plus All.
- `summarizeSales` takes a business filter.
- The tax estimate already worked on all orders by creation date, so it covers both businesses and includes unpaid sales. A test now pins that down (F5-03).

**Day close (F5-04, F5-05, F5-06):**
- `expectedSalesFor`, `currentClose`, `closeIsStale`, `lastStartingCash`, `closesForDate` and `closeReminderDue` are per business. Expected sales are what this phone **collected** for the business that day.
- A payment after the close makes the close stale; a pay-later sale doesn't.
- `unpaidOwed` / `unpaidOwedText` give "1 unpaid order · ₱89.00 still owed", shown as information.
- Pre-v4 closes (migrated to the Food Stall) count as the Food Stall's.

**Data:** `listFlowOrders` returns the orders created in the range, paid in it, or still unpaid (using the `createdAt`, `paidAt` and `paymentStatus` indexes). `saveDayClose` takes `businessId`.

**Reports UI:**
- Business filter chips (All | Grumpy's | Food Stall). The summary shows Sold (`net-sales`), Collected and Unpaid now.
- Under All, a compact "By business" table, narrowed after the phone-size check showed it overflowing.
- The tax card says it covers both businesses.
- Day close status lines are prefixed with the business.
- **[Claude Code: choose]** The filter also applies to Sales by option and the Senior/PWD log (their business column is T11).
- **[Claude Code: choose]** Businesses with no menu and no orders aren't offered.

**Close day UI:**
- A "Cash box" choice opens on the business in use, with the unpaid line.
- "Collected (N paid on this phone)" replaces "Expected sales". History rows carry the business tag.
- The 8 PM reminder is for the business in use.

**[Claude Code: choose] Whose cash a payment is:** a close counts the orders this phone recorded that were paid that day. Orders don't record the paying phone. That's fine with one phone; recording it is a T12 item, noted in the F5 spec.

**Test robustness:** the order page's long-press helper now uses `click({ delay })`. After 8 PM Manila the close reminder banner pushed tiles under the cart bar on the iPhone viewport, and the raw mouse press missed. This was time-of-day dependent, not caused by T10.

**Tests:**
- Domain: the F5-01 and F5-04 worked examples, per-business independence, staleness, the unpaid line, the legacy close, combined tax.
- Data: flow orders; a close per business.
- E2E (`e2e/specs/reports/money-flow.spec.ts`, real menus, clock fixed at noon): Sold/Collected/Unpaid with the By business table and filter; combined tax; per-business close with the unpaid line and the Reports status; a pre-v4 close shown as the Food Stall's.
- Two older close assertions now expect the new wording.

**Gates:** lint, typecheck, 981 unit tests, 228 E2E on both phones (2 expected skips). Checked at phone size in the preview.

## D67 — v4 T11: CSV files per business, customer and payment columns, the Unpaid CSV (F5-07..09)

**CSV (domain `csv.ts`):**
- **[Claude Code: choose] The business column:** every file gains a `business` column right after `date`, holding the business's label ("Grumpy's", falling back to the id). The day-closes CSV is included, though F5 didn't require it.
- The orders CSV adds `customer, payment_status, paid_at, payment_group_id` (at the end) (F5-08).
- **New `unpaidCsv` (F5-09):** `order_id, customer, business, created_at, items, amount`, oldest first, unpaid and not voided only. **[Claude Code: choose]** `order_id` was added so a row can be found in the app.
- Lines removed from an unpaid order are left out of the sales CSV, the Senior/PWD log and Sales by option.

**Data:**
- `exportCsv(db, kind, range, label, businessId?, now?)` writes business labels, and with a business keeps only its orders and closes. The file name then carries the business: `talakita-sales-grumpys-2026-Q4.csv`.
- The Unpaid CSV ignores the period: `talakita-unpaid-<Manila date>.csv`.

**UI:**
- Settings → Export: a Business choice (shown when more than one business has a menu) and an **Unpaid CSV (who owes now)** button.
- Reports under All, with more than one business: Sales by option rows split per business, and the Senior/PWD log gains a Business column (`salesByOption(..., { byBusiness })`; log rows carry `businessId`). A business filter narrows them (T10).

**Test robustness:** the order page's long-press now hovers (scrolling the tile clear and checking nothing covers it), then presses until the sheet shows. T10's `click({ delay })` still missed the second long-press on the iPhone viewport once.

**Tests:**
- Domain: orders CSV payment columns with a group payment; sales CSV business and removed lines; the Unpaid CSV; log rows and option sales per business; updated headers for the old CSV tests.
- Data: a business's files and their name; the Unpaid file.
- E2E (`e2e/specs/reports/exports.spec.ts`): orders CSV columns and the Grumpy's-only sales file; the Unpaid CSV; Business columns in the reports and the filter. The older CSV spec now expects the business column.

**Gates:** lint, typecheck, 987 unit tests, 234 E2E on both phones (2 expected skips). Not checked visually in the preview: the changes are a standard select, a button and table columns, all covered by E2E.

## D68 — v4 T12: sync for pay later and both businesses (F6-05..07)

**Already in place from T1–T8:** `businesses` and `paymentGroups` are synced tables. Beneficiaries stay local-only. Every order and item change is written field by field with `update()` (D63), as Dexie Cloud needs.

**Staff permissions (F6-06):**
- One list in `src/sync/permissions.ts`, used by Dexie Cloud's `ROLE_PERMISSIONS.staff`, the FakeCloud and the live E2E helper.
- **Staff may add:** orders, items, day closes, phone-sync rows and **payment groups**.
- **Staff may update:**
  - an order's void/print fields, **and the unpaid-order fields**: totals, customer, payment status, paidAt, payment group, cash, change;
  - an item's qty, discount type and amounts, `removed`.
- Products, businesses and settings stay owner-only.
- **[Claude Code: choose]** Dexie Cloud permissions can't say "only while unpaid". On every phone, the app's order rules (`isAllowedOrderChange`) keep paid orders locked, and the FakeCloud enforces the same rule in tests ("Staff can only void or print a paid order").

**Bug found and fixed (F6-05): seeded rows' timestamps.**
- Seeding stamped new businesses and menu items with "now". A phone joining a store later therefore had newer, untouched copies of the same rows (same ids), and "newer wins" would keep them over the owner's earlier renames and price edits. The owner-rename sync test caught it.
- **Fix:** rows the seed **creates** get `createdAt = updatedAt = SEED_TIME` (2000-01-01, older than any real edit, the same on every phone). Seed updates to existing rows keep real times. F6 spec note v4.2.

**F6-07:** Settings → About's privacy note now says customer names typed for pay-later orders are stored with the order and, with sync on, shared with the store's phones.

**Live store:**
- `e2e/utils/cloud.ts` `ensureStore` grants the new permissions, and updates an existing staff member whose permissions are older.
- **Not run here:** `e2e:live` uses the real Dexie Cloud test store. Before sync goes live, any staff invited under the old permissions needs them updated; there are no production stores yet.

**Tests:**
- Domain/data: the permission set.
- Fake cloud with two phones:
  - an unpaid edit with a soft-removed item, then paid on the other phone;
  - Pay all on staff (groups and paid orders reach the owner);
  - the owner's business rename reaches staff;
  - staff refused for businesses and for changing a paid order's amount or un-paying it;
  - customer names synced but Senior/PWD details never.
- Seed time.
- E2E (fake sync): a staff pay-later order appears on the owner's Unpaid tab, and paying it clears both badges. The About note.

**Gates:** lint, typecheck, 993 unit tests, 236 E2E on both phones (2 expected skips), and the sync build (`spike:build`).

## D69 — v4 T13: no setup screens, templates gone, CSV import in Settings, tips (F7-01..06)

**First launch (F7-01):**
- Setup is gone. `firstLaunch` saves the overview Q9 defaults (business name "Grumpy's", phone "Main phone", tax "Not sure yet", Gross) and seeds both menus in one transaction. The app opens on Grumpy's.
- **[Claude Code: choose] The business name:** the first business's label, "Grumpy's".
- `firstLaunch` changes nothing on a phone that's already set up, so it's safe on every start.
- Restore moves to Settings → "Restore or merge". **[Claude Code: choose]** While the phone is still on its first-launch defaults (a meta marker that any Settings change clears), restoring a full backup also takes its business, phone and tax settings, as setup's restore did.

**Templates removed (F7-02):**
- Removed: the Milktea, Carinderia and interim stall template files; `src/templates`; the domain template module and its validator (the seed loader has its own `parseSeedMenu`, so the validator wasn't needed; F7 spec note corrected); the starter-menu components; "Add from template" on Products; and the D41 `addProductsIfEmpty`. `countPricesToCheck` moved to `catalog.ts`.
- The Milktea and stall JSON files live on as **E2E fixtures** (`e2e/data/fixtures/`, with a small local converter in the builders). They stand for menus older phones already have, so "Check price" and menu sharing stay tested.

**Kept (F7-03):** the CSV menu import moved to a new **Settings → Advanced** section. Menu file share/import stays on Products. Everything else on the keep list is untouched and covered by the existing suites.

**Multi-phone UI (F7-04):** the History phone filter, the Reports "By phone" table and the "All phones" close line were already shown only with more than one phone. New E2E tests pin that down for one phone and for two.

**Tips (F7-06):**
- "↑ Switch businesses here." under the switcher, and "Pay later orders appear in Unpaid ↓" above the bottom bar.
- **Got it** stores the tip in `deviceSettings.tipsShown`; settings now carry `tipsShown` through split/join. Phones upgrading to v4 see the tips once.
- E2E settings default to both dismissed.

**Test infrastructure:**
- The E2E seeding helper now waits for the first launch to finish (the main bottom bar), then clears its products, store settings and the defaults marker before writing a test's data.
- The setup page object and the setup/seed-menu specs were replaced by `e2e/specs/first-launch/first-launch.spec.ts`. Specs that went through setup (restore, second-phone menu import, CSV import) now use first launch plus Settings/Products.
- The first-run branding test was dropped; About keeps the wordmark. CLAUDE.md's ™ rule was updated.

**Tests:** data (`firstLaunch.test.ts`): defaults and menus, idempotence, an already set-up phone, restore on defaults vs after a change, tips. E2E: first launch, tips, what's gone and what moved, one phone vs two.

**Gates:** lint, typecheck, 940 unit tests (template tests removed with the templates), 228 E2E on both phones (2 expected skips). Tips checked at phone size in the preview.

## D70 — v4 T14: final regression and traceability in CI; merge waits for the owner

**CI:** the lint job now runs `npm run trace -- --write`, then `git diff --exit-code specs/v4/traceability.md`. A pull request fails when a specs/v4 MUST has no test whose title starts with its ID, a test names an unknown requirement, an ID is defined twice, or the committed traceability table is out of date. The generated table has no timestamps, so the check is stable. CLAUDE.md lists `npm run trace`.

**Final regression (2026-12-05, branch `v4/grumpys`):**

| Check | Result |
|---|---|
| Lint, typecheck | clean |
| `npm run trace` | 56 / 56 MUSTs tested |
| Unit (`test:coverage`) | 42 files, 940 tests, 98.5% lines |
| E2E, Pixel 7 + iPhone 14 | 228 passed, 2 skipped (live Dexie Cloud, never in CI) |
| `@smoke` (the pull-request set) | 40 passed |
| `npm run build` / `npm run spike:build` | both build |

**Not done (owner):**
- **Merge `v4/grumpys` into `main` and deploy.** This brings E9 too (sync off in the normal build), so it needs the owner's explicit approval (tasks.md note, overview Q7). T14 stays half-ticked until then.
- **Live checks:**
  - `npm run e2e:live` wasn't run for T12; it updates the live test store's staff permissions.
  - The E9 two-phone test (`docs/E9_manual_test.md`) is still open.

**v4 summary:** T0–T13 done, Gate 1 and Gate 2 passed. Decisions D57–D70.

## D71 — Cloud sync on the live site (owner request, 2026-12-05)

The owner asked to turn cloud sync (HANDOFF_E9, v4 T12) on for the live GitHub Pages app.

- **Build:** CI's build job passes two **repository variables** to `npm run build`: `VITE_SYNC_ENABLED` and `VITE_DEXIE_CLOUD_URL`. With them, the deployed app includes sync (Settings → Cloud sync) and its CSP allows only that database (HTTPS and WebSocket). Without them, the site is the plain app, so this can be turned off again by deleting the variables.
- **The E2E job keeps building without the variables,** so the suite still tests the sync-off app. Sync itself stays covered by the FakeAdapter tests.
- **Secrets:** the database URL isn't secret. `dexie-cloud.key` / `dexie-cloud.json` stay git-ignored and are only used locally for admin commands.
- **Allowed origin:** `https://steelblaze8.github.io` added to the database's whitelist with the Dexie Cloud CLI, so sign-in from the live site isn't refused.
- **Owner's open items:**
  - Dexie Cloud's plan and seat limits (the evaluation plan has few sign-in places).
  - The E9 two-phone manual test, now possible on the live site.

## D72 — Records that existed before sync now reach the store (owner report, 2026-12-06)

The owner and a second owner were both in the live store, but their menus didn't match. A read-only export of the cloud data showed why. The store held the second owner's 42 default menu rows and only one row from the owner's phone: the one item they had added after sync was on. None of the owner's earlier menu edits or sales were in the cloud.

- **Cause:**
  - Joining or creating a store moved this phone's records in with `modify({ realmId })`.
  - Dexie Cloud sends that as an *update*, and an update doesn't create a record the server lacks.
  - Records written before the phone had sync (the sync-off build) had never been uploaded. Dexie Cloud's own first-sign-in upload skipped them because the tables were already marked synced from the signed-out start.
  - So these records stayed on the phone with the store's realmId, but the cloud never had them.
- **Fix:**
  - `moveIntoStore` now writes each record back whole (`bulkPut`). Dexie Cloud sends that as an upsert, which creates the record in the cloud.
  - The claim that runs after each sync now also picks up store records with **no `owner`**. The addon stamps `owner` on every record it sends or receives, so a missing owner means the record never reached the cloud.
  - Owners re-send all of them. Staff re-send only their own sales, items, day closes and phone-sync row, as before.
  - Re-sending stamps `owner`, so it happens once.
- **Effect on the live store:** once the owner's phone runs this version, its menu (with its price edits) and its old sales upload. The cloud's copies of the default items are replaced by the owner's, and the second owner's phone receives them. Rows the second owner's phone created already have an owner, so that phone doesn't push its defaults back.
- **Known leftover:** each phone created its own store-settings row before joining. Both are in the store now and hold the same values. Choosing one is left for later.
- **Tests:** `src/sync/dexie-cloud.test.ts` has a write spy that stands in for the addon's write layer. Three new tests check whole-row moves, the one-time re-send for owners, and staff limits.

## D73 — F8 T8.0: Bluetooth printer spike (GOOJPRT PT-210)

**Status: done (2026-12-09).** The owner's PT-210 is BLE and prints from Chrome on Android, so F8 goes ahead. Run 2 (ñ with Chinese mode off, `FS .`) changed nothing: the printer stays in Chinese mode, so ñ → `n` is final.

- **Page:** `#/dev/printer`, only in `npm run dev` and the `printer` preview build (`npm run printer:build` + `npm run printer:serve`, port 4175). The live build folds it away and emits no chunk for it (checked: no spike code in `dist/`).
- **Real-phone access:** Web Bluetooth needs HTTPS, so the phone opens the preview through a Cloudflare quick tunnel, as in D52 (`npx cloudflared tunnel --url http://localhost:4175`). The build is sync-off, so no whitelisting is needed.
- **What it does:** connects by name (`PT`, `MTP`, `GOOJPRT`, …) or with "show all devices". It opens a broad list of known BLE printer services (`0x18F0`, `e7810a71-…`, `49535343-…`, `0xFF00`, `0xFFE0`, …), logs every service and characteristic, and picks `0x2AF1` when it's there. Tests: plain test print, a 40-line slip, a chunk-size sweep (20–512 bytes), ñ under ESC t 0/2/16/19 and ₱ candidates with the "P"/"PHP" fallbacks, and bold / double height / double width / inverted / alignment. **Copy log** copies the log with the Chrome version for this entry.
- **Throwaway:** `src/ui/dev/PrinterSpike.tsx`, `src/print/spike/` and the `printer:build` / `printer:serve` scripts were removed in T8.3 (D75). `src/print/webBluetooth.d.ts` (the Web Bluetooth types) stays for `WebBluetoothPrinter`.

**Findings (run 1, owner's phone: Android 10, Chrome 158):**

| Question | Result |
|---|---|
| BLE (shows in Chrome's chooser)? | **Yes.** Found by the `PT` name filter; no need for "all devices". |
| Advertised name | `PT-210` |
| Service / write characteristic | **`0x18F0` / `0x2AF1`, write without response.** The unit also exposes `49535343-…` (ISSC), `e7810a71-…`, `0xFF00`/`0xFF02` and `0xFEE7`/`0xFEC7`; the app uses `0x18F0` and asks for the others only as optional services. |
| Largest reliable bytes per write; gap needed | Every size from 20 to **512** printed in full with no gap. **[Claude Code: choose] The app writes 100 bytes per write, no gap:** run 1's default, comfortably inside the range, and a 330-byte slip still takes ~20 ms. |
| 40-line slip complete? | **Yes**: lines 01–40 and the END line all printed (owner). |
| ñ | **Not printable as sent.** The printer starts in Chinese double-byte mode: every byte ≥ 0x80 swallowed the next byte (the `a` after ñ vanished, CP1252's `0xF1 0x61` printed as one CJK character, and each ₱ try ate its `1`). **Decision: ñ → `n`, and the encoder sends only printable ASCII as text** (F8-15). Run 2 sent `FS .` (Chinese mode off) first, and the printout was identical to run 1: this firmware ignores it. |
| ₱ | No code page has it. **Fallback `P`** ("P 245.00" printed cleanly in double height). |
| Bold, double height, inverted (GS B) | **All work:** `ESC E`, `GS !` 0x01 / 0x10 / 0x11, `GS B` (inverted UNPAID), and `ESC a` alignment. |
| `getDevices()` | **Not available** on the owner's Chrome 158 (Android). So no silent reconnect after the app reopens: per F8-02, printing shows **Reconnect printer** (one tap, Chrome's chooser) on the first print after a restart. Reconnecting the same device object within a session needs no chooser. |
| Layout notes | 32 columns of font A confirmed. The slip footer (40 characters) is longer than 32, so `renderSlipText` word-wraps it. |

**Owner decision:** the printed slip has **no** "Powered by TalaKita · Steelblaze Solutions" line (F8-13 item 9 removed). The on-screen slip keeps whatever it shows today.

## D74 — F8 T8.2: printed slip layout, ASCII fallback, encoder, chunking (F8-13..17)

- **`renderSlipText` returns `PrintLine[]`** (`{ text, bold?, tall?, invert?, center? }`), not bare strings. Each `text` is a finished line of at most 32 printable ASCII characters. The style travels with it, so the encoder needs no markers inside the text. `src/print/escpos.ts` turns the lines into bytes.
- **[Claude Code: choose] Centring is done by the printer** (`ESC a 1`), not by padding with spaces. That way the inverted UNPAID box shades only `" UNPAID "`. The spike confirmed `ESC a` works.
- **Paid slips have no PAID line, and reprints no REPRINT line (owner, 2026-12-09).** A paid slip shows Cash/Change when they were recorded; an unpaid one prints the inverted UNPAID box. F8-07 is withdrawn; `printCount` is still kept (F8-11). The customer line shows only when the order has one. Paid-together orders also print "Paid together with N other orders" with the group's cash and change.
- **Items:** `qty x name`, with wrapped lines indented under the name and the line total on the last line. Options are listed on the next line, indented by 2. Lines soft-removed from an unpaid order are left out. A voided order prints `*** VOIDED ***` and the reason.
- **Discount line:** "Senior discount 20%" or "PWD discount 20%" when the order has only one kind, otherwise "Senior/PWD discount 20%". Beneficiary names and IDs are never printed (F8-16).
- **Text fallback (`toPrintable`):** NFD with the accents dropped (ñ → n, é → e), `₱` → `P`, `·` `–` `—` → `-`, curly quotes → straight quotes, `…` → `...`, `×` → `x`. Anything else (emoji, CJK) becomes `?`. The encoder also maps anything outside printable ASCII to `?`, as a second guard against Chinese mode (D73).
- **Writes:** `chunkBytes` sends 100 bytes per write by default (`CHUNK_SIZE`, D73). The slip ends with 3 line feeds (no cutter).
- **The on-screen slip (`slipToText` / `OrderSlip`) is unchanged:** it keeps "Powered by" and ₱. Only the printed slip drops them.

## D75 — F8 T8.3: Settings → Printer, the printer adapter, reconnecting (F8-01..04)

- **Layers:** `PrinterAdapter` (`src/print/adapter.ts`) has two implementations. `WebBluetoothPrinter` is the only app file that touches `navigator.bluetooth`; `FakePrinter` is for unit tests. `PrinterService` (`src/print/printerService.ts`) holds the state (unsupported / none / disconnected / connecting / connected / printing / error) and has no React in it. The UI reads it through `usePrinter()`, and the app has one service (`printerService()`).
- **[Claude Code: choose] The chosen printer is remembered in `localStorage`** (`talakita.printer`: id and name), not in Dexie. It is per phone, never synced and not in backups, which is what the spec asks for. That also means no schema change.
- **Reconnecting (F8-02):**
  - On launch, the app reconnects without a tap where Chrome has `getDevices()`.
  - The owner's Chrome 158 doesn't (D73). There, Settings shows "PT-210: not connected" and **Reconnect printer**, which opens Chrome's chooser filtered to that printer's name: one tap to pick it.
  - A printer switched off and on again in the same session reconnects without the chooser (the same device object).
- **Connection:** Chrome lists devices by name prefix (`PT`, `MTP`, `GOOJPRT`, `RPP`, `MPT`). The app tries `0x18F0`/`0x2AF1` first, then the other common 58mm printer services. Writes go one at a time, 100 bytes each. Closing the chooser isn't treated as an error.
- **Test print:** `renderTestSlip` prints "TalaKita test print", the printer's name, the time, a sample line and a bold double-height TOTAL.
- **iPhone (F8-03):** the section shows only "Printing needs Chrome on Android", with no buttons.
- **E2E:** `e2e/utils/fakeBluetooth.ts` injects a pretend PT-210 behind `navigator.bluetooth` with an init script, so the real `WebBluetoothPrinter` runs. The `fakePrinter` fixture reads back the bytes it received. The page object is `PrinterSettingsPage`.
- **The spike page is removed**, along with its preview scripts. To try printing on the phone, run the normal build through the tunnel: `npm run build`, `npm run preview`, then `npx cloudflared tunnel --url http://localhost:4173`.
- **Customer name (owner, 2026-12-09):** optional on the printed slip (shown only when there is one). Pay-later orders still require a name (F3-05/F3-06 unchanged).

## D76 — F8 T8.4: Print buttons, Off / Ask / Always, printing after paying (F8-04..06, F8-08)

- **[Claude Code: choose] "Print after saving an order" is kept on this phone** (`localStorage` `talakita.autoPrint`, default Off), next to the remembered printer (D75). Printing is per phone, so it isn't synced and isn't in backups. Settings → Printer has the three choices, and they also apply after Mark paid and Pay all (F8-08).
- **The Print button (F8-04, F8-06)** sits on every slip view (after saving, History, Unpaid), except voided orders. Its text says what a tap does:
  - **Print slip** when connected;
  - **Connect printer** or **Reconnect printer** when not, and then it prints, so one tap does both;
  - **Printing…** while sending.

  Below it, a line shows the printer's state, any error, and "Slip sent to the printer." when it's done. It's hidden on iPhone (F8-03).
- **Ask:** the save confirmation on the order screen gets a large **Print slip** button under it. After Mark paid, the slip shows "Paid. Print the updated slip?" with **Print updated slip**. After Pay all, a sheet offers **Print N slips** (one per order) or **Not now**.
- **Always:** prints right after saving, Mark paid or Pay all. **[Claude Code: choose] It only prints when the printer is already connected**, and never opens Chrome's chooser by itself. Saving and paying never wait for it (F8-09). A slip that can't print yet is left for the queue (T8.5).
- **[Claude Code: choose] Pay all prints one slip per order** (the spec's default), each with "Paid together with N other orders" and the group's cash and change.
- **Slips are loaded fresh when they print**, so a slip printed after paying shows the payment. Printing stops at the first failure.

## D77 — F8 T8.5: waiting slips, print records, voids (F8-09..12)

- **[Claude Code: choose] The queue and print records live in this phone's print book**, in `localStorage` (`talakita.printBook`), next to the remembered printer and the Off/Ask/Always choice (D75, D76). They are not on the order:
  - `Order.printStatus` is a synced field, and the spec says print status is per phone.
  - Keeping it local means no Dexie version, no migration, and nothing new in backups.
  - `Order.printStatus` stays `'none'`; the spec's design note is updated to match.
  - Each record is the last `printedAt` and the `printCount`. Only the newest 500 records are kept, so `localStorage` stays small.
- **What gets queued:**
  - **Always** with the printer not connected queues the slip (it never opens Chrome's chooser, D76).
  - A failed print queues every slip of that job that didn't go out, whether it was started by a tap or by Always.
  - Closing Chrome's chooser after a tap queues nothing: the seller said "not now".
- **Printing the queue:**
  - The queue prints by itself, oldest first, whenever the printer goes from not connected to connected. That covers Reconnect in Settings, a tap on any Print button, and the silent reconnect on launch where Chrome allows it.
  - **Print waiting slips** does the same on a tap, connecting first when needed.
  - One print job runs at a time (`SlipPrinter`), so slips never interleave.
  - A slip the queue printed during a tap isn't printed a second time by that tap.
- **"N slips waiting"** is a bar at the top of every screen, shown only while something is waiting (not on iPhone). It has **Print waiting slips** and **Show**. Show opens the list: order number, total and customer, each with **Remove**.
- **Voids (F8-12):**
  - Voiding on this phone takes the order off the queue.
  - An order voided on another phone (it arrives by sync) is dropped when the queue next prints, and never printed.
- **Saving never waits (F8-09):** nothing awaits the printer. An E2E test checks that with a printer that takes bytes and never answers.

## D78 — F8-20: the slip logo (owner, 2026-12-09)

- **Owner request:** Grumpy's logo at the top of the printed slip instead of "Grumpy's All Day Breakfast".
- **[Claude Code: choose] Per business, chosen in Settings → Printer → Slip logo, kept on this phone** (`localStorage` `talakita.slipLogos`, about 12 KB per logo):
  - The printer is per phone (D75), so its logo is too. No schema change, not synced, not in backups.
  - A business without a logo keeps its name. The Food Stall stays as it is unless a logo is added for it too.
  - On a second phone the logo would be added again there. If that matters later, it can move to the synced `businesses` table with a schema version.
- **[Claude Code: choose] How the picture becomes a printed logo:**
  1. White and transparent margins are trimmed.
  2. It is scaled to fit **384 × 384 dots**, the full printable width (48mm), never enlarged. *(First 256 dots; the owner asked for 3× the size on 2026-12-09, and 384 is as wide as the PT-210 prints. Grumpy's logo is 384 × 371 dots, about 48 × 46mm.)*
  3. It becomes black and white at mid-grey; the printer has no grey. Fine shading prints solid black or white, so a bold black-and-white logo like Grumpy's prints best.
  4. It is stored ready to print.
  5. Settings shows the stored bitmap itself, so the preview is exactly what prints.
- **ESC/POS:** `GS v 0` raster, in bands of 24 rows, right after `ESC @` and before "ORDER SLIP".
  - The logo is centred by padding it to the full 384-dot width, not with `ESC a`, which some printers ignore for pictures.
  - Raster data is binary, but it is part of a command, so the Chinese-mode problem (D73) doesn't apply. This still has to be confirmed on the real printer.
- **[Claude Code: choose] Pacing:** writes larger than 2 KB (only a slip with a logo) pause 20ms after each 100-byte chunk, so at most 5 KB a second, about 3.5s for a full-width logo (18 KB). That gives the PT-210's buffer time to keep up. The spike only proved unpaced writes for small slips (D73). Text slips are not paced.
- **Not yet tried on the PT-210.** The manual checklist (T8.6, F8-19) adds: the logo prints centred, whole, and not garbled; time to print; battery.
- **One printing phone (owner, 2026-12-09):** the store runs one phone with the printer; the other phones keep Print after saving on Off, and their orders are printed from the printing phone's History once they sync. So the logo stays on the printing phone and isn't synced. The PT-210 takes one Bluetooth connection at a time; printing from any phone (sending print jobs through sync) would be its own spec.
- **Full width tried (owner, 2026-12-09):** a 384-dot logo printed whole and centred on the PT-210 (L2). The limit is back at 256 dots for the owner to compare the two sizes; the spec and this entry get the final size once the owner picks.

## D79 — F8 T8.6: tests with the pretend printer, the owner's checklist (F8-18, F8-19)

- **[Claude Code: choose] The print record shows on the slip:** under a single slip's Print button, "Printed once · last 9:41 AM", "Printed 2 times · last …" (the date instead of the time on another day), or "Waiting for the printer". It answers "did this one print already?" at the counter. It also makes F8-18's "a second print counted but identical" visible to the E2E test, which compares the two printouts byte for byte.
- **F8-18 is covered across** `e2e/specs/printing/printer-settings.spec.ts`, `print-slips.spec.ts` and `print-queue.spec.ts`: connect, Off/Ask/Always, Print from History, the reprint, queue then print on reconnect, a printer that never answers, and the iPhone note.
- **F8-19:** `docs/F8_manual_test.md`, written in the same way as the E9 checklist: tables with an empty Result column. Besides the spec's list it covers:
  - the full-width logo: centred, whole, how long it takes, three logo slips in a row;
  - the printer out of range;
  - running out of paper.

  It runs on the normal build through the tunnel (D75), whose data is separate from the live app. `tests/f8-manual-checklist.test.ts` only checks that every case is in the checklist; the results come from the owner.

## D80 — The slip logo is synced with the business; footer centred; logo size (owner, 2026-12-09)

- **Owner: the logo syncs, so every phone's slip looks the same.** This replaces D78's "kept on this phone".
  - The logo is a new optional field on the business, `Business.slipLogo` (`{ width, height, data }`, the 1-bit bitmap in base64). Businesses already sync, so it reaches every phone in the store, and it is in backups and menu files.
  - The printer and Off / Ask / Always stay per phone (D75, D76).
- **[Claude Code: choose] No new Dexie version.** The field is optional and not indexed, and no existing data needs changing. A version bump would upgrade a synced table, which Dexie Cloud advises against (D47). Older copies of the app keep the field as it is. Backups:
  - check the field when it is present (`isSlipLogo`: whole bytes per row, at most 384 × 384 dots, exact base64 length);
  - refuse a damaged one;
  - carry a sound one through.
- **Who can change it:** like the other business fields, only the owner's changes sync (staff phones can't write `businesses`, permissions.ts). Setting or removing it bumps the business's `updatedAt`, so the newest change wins.
- **No carry-over** from the phone-only version (`talakita.slipLogos` in localStorage). That version only ever ran in the tunnel preview, never in the live app. Add the logo again once.
- **Size:** the owner tried full width (48mm, printed whole and centred) and 32mm. It is now at most **224 dots (about 28mm)**: chosen by the owner after printing it (2026-12-09). Logos already saved at another size still print as saved: the printed size is set when the picture is added.
- **Footer:** "This is not an official receipt/invoice." is 40 characters, so it takes two lines at 32 columns. It stays word-for-word (copy rule) and is now **centred**, so the two lines read as one block. A smaller font (font B, 42 columns) would fit it on one line, but the spike didn't test font B on the PT-210.
- **E2E note:** Playwright reuses a server already on port 4173, and Vite refuses a second preview of the same project. While a phone-test preview (`npm run preview` for the tunnel) is running, stop it before `npm run e2e`, or the tests run against that older build.
- **Slip logo without Bluetooth (2026-12-09):** since the logo is saved with the business, Settings → Printer → Slip logo shows on every phone, iPhone included. Only the printer controls need Chrome on Android. Found when CI's Linux Chromium, which has no Web Bluetooth, failed the two-phone logo test on `main` and the deploy was skipped.

## D81 — F9 late entries: sale time on Review, closed days (T9.1, T9.2)

- **[Claude Code: choose] The sale time survives a reload.** It's kept with the cart in session storage (as the cart is, so an accidental reload mid-sale loses nothing), and the banner stays visible. Session storage ends with the app, so reopening the app is back to Now (F9-05). It's also dropped when the cart empties (Back to now, clear, the last line removed, saving), so the next order is never backdated by accident.
- **[Claude Code: choose] The closed-day warning (F9-08) is for paid late entries only, and asks after the payment sheet.** A pay-later sale brings no cash, so it doesn't change the close (F5-04) and saves with no warning. For a paid one, Paid → Done shows "Dec 9 is already closed for Grumpy's." with Save anyway · Cancel; Save anyway saves with the cash already entered. A sale made now never warns, even if today is closed (unchanged since v2).
- **[Claude Code: choose] `lateSinceClose` counts by the paid day,** the same rule as the close's expected cash (`expectedSalesFor`). A late pay-later sale paid another day doesn't flag the old close.
- **Reports:** a close with late entries saved after it shows "Closed before 1 late sale" in place of "Sales changed"; any other change still shows "Sales changed".
- **Close again** opens Close day at `#/close/<date>/<business>` with that date and cash box chosen. The day's close is stale, so the re-close form shows at once; saving it supersedes the old close (Re-closed in the history).
- **Sheet:** Now (applies at once), Yesterday, Pick a day (today and the 14 before it, F9-02), Time. Picking a day sets the time to 12:00 PM, or to the current time for today. "Use this sale time" is disabled with the reason when the time is in the future. A sale time that goes past the 14 days while Review is open (after midnight) disables Paid and Pay later with the same message.
- **[Claude Code: choose] Showing (T9.3):** the "Late entry · Entered Dec 10, 9:14 AM" line sits under the slip on screen, not inside it, so the slip on screen still matches the printed one (F9-10). History's row also says "late entry" in its accessible name. "Includes N late entries" counts non-voided late entries by their sale day, for the business filter in use, under the summary of a day or a quarter. In History, orders at the same sale time are listed newest entry first.
- **Known limit (F9 notes):** a close counts only this phone's orders, so the closed-day warning and "Closed before N late sales" only see late entries made on the phone that closed. A late entry on another phone of the store reaches that day by sync, and the E9 coverage line can't tell, because that phone may have synced after the day ended.
- **Schema:** `Order.enteredAt` follows D80's exception (optional, unindexed, no Dexie version). CLAUDE.md now says so next to the schema rule.

## D82 — F10–F15 improvements (owner's list, 2026-12-23)

- **Payment method and notes** (`Order.paymentMethod`, `Order.note`, `OrderItem.note`, `PaymentGroup.paymentMethod`) follow D80's exception: optional, unindexed, no Dexie version. Backup import checks them.
- **[Claude Code: choose] Cash is stored as nothing.** A missing method means cash, so every sale before F10 and every cash sale look the same, and an older copy of the app never meets a value it doesn't know for them.
- **[Claude Code: choose] Close day counts cash only.** GCash and Maya are listed as "not in the cash box". They never make a close stale and never show the closed-day warning.
- **[Claude Code: choose] A phone still on the older version** counts GCash and Maya as cash in its own Close day until it updates. Update every phone before using them.
- **Black for Grumpy's without rewriting stored data (F14-01).** The old default `#B45309` on `grumpys` is read as `#111111` in `listBusinesses`. Businesses sync and only the owner's phone may write them, and a restored older backup would bring amber back; reading it as black covers all of these. The one side effect: that exact amber can't be picked for Grumpy's any more.
- **[Claude Code: choose] TalaKita's own green stays** on the wordmark, the app icon and the installed app's colour. Success messages and "Balanced" stay green too, so black never has to mean "good".
- **[Claude Code: choose] Category colours** go by the business's category order, eight at most, then grey. The category name is always beside the dot.
- **[Claude Code: choose] Review hides "₱109.00 × 1"** for a single item with no discount, because the line's amount already says it (F14-08: about 87px a line).
- **[Claude Code: choose] Today is compared with last week's full day, with no percentage:** at 10 AM a percentage would always look like a bad day.
- **[Claude Code: choose] Searching History by number:** "109" is an amount. An order number needs `#`, or at least 4 of its characters.
- **Products added by hand (F15)** are built in from a file the owner shares (Products → Share menu) with `npm run menu:builtin -- <file>`. They keep their original id, so phones that already have them get no second copy.

## D83 — Release 0.5.0: staff permissions for the new fields (2026-12-23)

- **Found while preparing the release:** Dexie Cloud lets staff change only listed order fields, and F10/F11's `paymentMethod` and `note` weren't listed. A staff phone taking GCash for an unpaid order, or changing a note, would have had it refused. They are now in `permissions.ts`, and a test fails if a field an unpaid order can change is ever missing there.
- **[Claude Code: choose] The owner's phone updates existing staff.** Permissions are saved on the member when invited, so staff invited before 0.5.0 keep the old list. When the owner's phone runs the new version, it gives outdated staff today's staff permissions: once per member and app start, never for owners, declined invites or other stores. Until then those two changes from a staff phone are refused.
- **Not run:** `npm run e2e:live` (the real Dexie Cloud test store).
