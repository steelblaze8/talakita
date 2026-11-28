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
