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
- Day/quarter grouping always uses `Intl` with `Asia/Manila`. Only `manilaDayStartUtc` (turning a day into a UTC instant for range queries) uses the fixed UTC+8 offset, which is safe because the Philippines has had no DST since 1978.
