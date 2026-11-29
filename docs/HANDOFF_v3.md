# TalaKita — Enhancement Handoff v3 (E7, E6, E8)

The MVP (`docs/HANDOFF.md`) and v2 (`docs/HANDOFF_v2.md`: product options, starter menus and the interim seed menu, end-of-day close) are implemented and deployed. This handoff covers:

- **E7** – Playwright test architecture: refactor all existing E2E tests to industry-standard page objects.
- **E6** – Decrease quantity from Repeat last.
- **E8** – Branding and attribution (Steelblaze Solutions).

Cloud sync (E9) is a separate handoff (`docs/HANDOFF_E9_sync_spike.md`). Don't start it here.

## How to work

1. Save this file as `docs/HANDOFF_v3.md`.
2. Read `CLAUDE.md`, `docs/DECISIONS.md` and the existing `e2e/`, `src/` structure first.
3. Do E7 first, so the E6 and E8 tests are written to the new standard.
4. Pause and summarize for the owner after each milestone (§4).
5. Record any [Claude Code: choose] decision in `docs/DECISIONS.md`.

## 1. E7 – Playwright test architecture

### 1.1 Add these rules to `CLAUDE.md` first

They apply to every E2E test from now on.

### 1.2 Structure

```
e2e/
  pages/        # one class per screen: OnboardingPage, OrderPage, CheckoutPage, SlipPage,
                # HistoryPage, ReportsPage, DayClosePage, ProductsPage, ProductEditorPage, SettingsPage
  components/   # shared UI: CartBar, OptionSheet, RepeatLastStepper, Toast, BackupBanner,
                # CheckPriceBadge, BottomNav
  fixtures/     # test.extend: page objects, seeded state, phoneA/phoneB contexts, fixed Manila clock
  data/         # builders/factories: aProduct(), anOptionGroup(), anOrder(), menu JSON, CSV samples
  utils/        # IndexedDB seed/reset, backup file read/write, Manila date helpers
  specs/        # *.spec.ts by feature: onboarding/, orders/, products/, reports/,
                # day-close/, backup-merge/, offline/, branding/
```

### 1.3 Rules

- Locators only in page and component objects, as `readonly` `Locator` properties or small locator methods (e.g. `productButton(name: string)`). Specs never call `page.locator()`, `page.getBy*()` or `page.$()`.
- Assertions only in specs. Page and component objects expose:
  - actions (`addProduct`, `chooseOption`, `saveOrder`, `voidOrder(reason)`),
  - getters that return `Locator`s or plain values (`totalAmount`, `lineByName(name)`).
  They never call `expect`.
- Locator priority:
  1. `getByRole` with an accessible name,
  2. `getByLabel` / `getByPlaceholder` / `getByText`,
  3. `getByTestId`, only where no stable accessible handle exists (e.g. grid tiles, totals).
  Never use CSS or XPath tied to styling or DOM structure. Add accessible names or `data-testid` to the app where needed. That's an allowed app change.
- Web-first assertions only (`await expect(locator).toHaveText(…)`). No `waitForTimeout`, no fixed sleeps, no manual polling loops.
- Fixtures (`test.extend`) provide page objects plus preconditions:
  - `onboardedApp`, `seededMenu`, `withOrders(n)`,
  - `phoneA` / `phoneB` (separate browser contexts for merge tests),
  - `manilaClock(date)` using `page.clock`.
- Test data comes from builders and factories with readable defaults. Seed state through the app's import or an IndexedDB util. Only the specs that test a flow click through it; everything else seeds.
- Isolation: a fresh context and storage per test, parallel-safe, no ordering dependencies, no shared mutable state between specs.
- Tags:
  - `@smoke` covers 3-tap sale, product with options, Senior/PWD discount, void, backup → restore, two-phone merge, offline sale, and day close.
  - Everything else is `@regression`.
- Naming:
  - Specs describe behaviour ("voided order is excluded from daily totals").
  - Page object methods are verbs; getters are nouns.
- Config:
  - `trace: 'on-first-retry'`, `screenshot: 'only-on-failure'`, `video: 'retain-on-failure'`.
  - Retries `2` in CI and `0` locally.
  - Projects: Android (Chromium, e.g. Pixel 7) and iPhone (WebKit, e.g. iPhone 14).
- Lint:
  - `eslint-plugin-playwright` with recommended rules.
  - `no-restricted-syntax` / `no-restricted-imports` rules (or a small custom rule) that fail on `expect` inside `e2e/pages/**` and `e2e/components/**`, and on `page.locator` / `page.getBy*` inside `e2e/specs/**`.

### 1.4 CI (GitLab) — owner decision

- Merge requests: run unit tests plus `npx playwright test --grep @smoke`.
- Default branch (main): run the full suite (unit + all E2E) before the `pages` deploy job.
- Keep the HTML report and traces as artifacts on failure.

### 1.5 Refactor plan (no behaviour changes)

1. Add the structure, fixtures, lint rules and Playwright config changes.
2. Migrate one screen (OrderPage plus the CartBar component) and its specs. Pause for owner review of the pattern.
3. Migrate the remaining screens one at a time. After each, the full suite must have the same pass/fail results as before.
4. Remove the duplicated helpers and the old locator code.
5. Confirm lint fails on a deliberately bad sample (`expect` in a page object, raw locator in a spec), then remove the sample.

Done when: every spec follows the rules, lint enforces them, the suite is green on both projects, and CI uses the tag strategy.

## 2. E6 – Decrease quantity from Repeat last

### 2.1 Behaviour

- Replace the "Repeat last" button with a stepper for the most recently added cart line: `[ − ] Milktea – Okinawa, 700ml ×2 [ + ]`
- **+** adds one more of that exact line (same product, options and discount type). This is the current Repeat last behaviour.
- **−** decreases that line by one.
  - At ×1, − removes the line, shows an Undo toast (about 5 seconds), and moves the stepper to the previous most recently added line.
  - Undo restores the line with its previous quantity and position, and makes it the stepper's line again.
- The stepper always shows the line's display name and quantity, so it's clear what − will affect.
- Hidden when the cart is empty.
- Totals and Senior/PWD discounts recalculate immediately.
- Tap targets ≥ 48px, and the stepper has accessible names: "Increase quantity of <name>" and "Decrease quantity of <name>".

### 2.2 Implementation notes

- Track "last added" as an ordered stack of cart line keys (the same merge key as E1: productId + sorted option ids + discountType). Changing a line's quantity in Checkout doesn't reorder the stack. Removing a line removes it from the stack.
- Put the cart logic in `src/domain` (pure functions) with unit tests.

### 2.3 Tests

- Unit: stack push/pop, decrease to zero removes the line, undo restores quantity and position, the stack after a line is removed in Checkout, merge-key behaviour with options.
- E2E (E7 style):
  - + and − update qty and total,
  - − at ×1 removes the line and Undo restores it,
  - the stepper moves to the previous line,
  - the stepper is hidden on an empty cart,
  - a Senior/PWD-marked line recalculates its discount,
  - works for both a simple product and a product with options.

## 3. E8 – Branding and attribution

### 3.1 Single brand config

`src/config/brand.ts`:

```ts
export const BRAND = {
  appName: 'TalaKita',
  appTagline: 'Sales Tracker for small food sellers. I-tala ang kita.',
  developerName: 'Steelblaze Solutions',
  copyrightHolder: 'Steelblaze Solutions',
  copyrightStartYear: 2026,
  contactEmail: 'jgg.projectbuilds@gmail.com',
  website: '',      // empty = hidden
  facebook: '',     // empty = hidden
} as const;
```

- Everything below reads from `BRAND`. No hardcoded developer name, email or app name anywhere else (including the manifest, `index.html` meta tags and the slip).
- The manifest and `index.html` values are generated at build time from `brand.ts` (via a Vite plugin or `vite-plugin-pwa` manifest config) [Claude Code: choose].
- The app name (TalaKita) and the developer name stay separate fields, so renaming the developer never touches the product name.

### 3.2 Where it appears

- About screen (Settings → About):
  - "TalaKita™" wordmark (text only, no logo file yet) and the tagline,
  - version (from `package.json`) and build date,
  - "Made by Steelblaze Solutions",
  - "© 2026 Steelblaze Solutions. All rights reserved." The year range is computed: `© 2026` in 2026, `© 2026–2027` from 2027 on (Manila time),
  - contact as a `mailto:` link, plus website and Facebook only if set,
  - a privacy note: data is stored on this phone; Senior/PWD details stay on this phone; backups are files the user controls,
  - a "Not an official receipt/invoice" positioning note.
- Order slip footer, above the existing "This is not an official receipt/invoice." line: "Powered by TalaKita · Steelblaze Solutions", in small text.
- First-run screen: "by Steelblaze Solutions" under the TalaKita name.
- PWA manifest and meta tags: `name`, `short_name`, `description` (tagline), `author` meta, `application-name`.
- ™ on "TalaKita" only on the About screen and first-run screen, not on every mention. Never use ® (not registered).

### 3.3 Code ownership

- Replace any open-source license with a proprietary `LICENSE`: "Copyright (c) 2026 Steelblaze Solutions. All rights reserved." plus standard no-use-without-permission wording.
- Add a short copyright header to source files only if it's cheap via lint/format tooling [Claude Code: choose]. Not required.
- The repo stays private.

### 3.4 Tests

- Unit:
  - copyright year range (2026, 2027, and a fixed start year),
  - a guard test that scans `src/`, `index.html`, `public/` and the generated manifest config, and fails if "Steelblaze" or the contact email appears anywhere except `src/config/brand.ts`. This makes a future rename a one-file change.
- E2E (E7 style):
  - the About screen shows the developer name, © line, mailto link and privacy note; empty website/Facebook are hidden,
  - the slip footer shows "Powered by TalaKita · Steelblaze Solutions" above the not-an-official-receipt line,
  - the first-run screen shows "by Steelblaze Solutions",
  - the manifest has the expected name and description.

## 4. Build order (milestones)

1. E7 setup: rules in `CLAUDE.md`, structure, fixtures, config, lint rules, CI tag split.
2. E7 pilot: migrate OrderPage + CartBar and their specs. Pause for owner review.
3. E7 full migration, one screen at a time, with pass/fail results matching before. Lint enforcement verified.
4. E6: domain + unit tests, UI, E2E.
5. E8: brand config, About screen, slip footer, first-run, manifest/meta, LICENSE, guard test, E2E.
6. Regression: full suite green on both projects in CI, deploy to GitLab Pages, update `docs/DECISIONS.md`.

## 5. Out of scope

- E9 cloud sync (separate handoff).
- Logo files or visual redesign.
- Any change to tax, discount or merge logic other than what E6 needs.
