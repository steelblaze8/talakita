# TalaKita

**Sales Tracker for small food sellers. _I-tala ang kita._** Your digital listahan.

Offline-first, mobile-first PWA for a small non-VAT Philippine food seller: record sales in ≤ 3 taps, apply Senior
Citizen / PWD discounts to marked items, see daily totals and a quarterly tax estimate, and back up / merge data
between two phones. Not a BIR-accredited system; order slips are not official receipts/invoices.

**Live:** https://steelblaze8.github.io/talakita/ (deployed from `main` by GitHub Actions after all tests pass)

- Spec: [docs/HANDOFF.md](docs/HANDOFF.md) · Decisions: [docs/DECISIONS.md](docs/DECISIONS.md) · Conventions: [CLAUDE.md](CLAUDE.md)

## Develop

```sh
npm ci
npm run dev            # local dev server
npm test               # unit tests (Vitest): src/domain + src/data
npm run test:coverage  # with 90% thresholds
npm run lint           # ESLint (incl. architecture import rules)
npm run typecheck
npm run e2e:install    # one-time: Playwright browsers
npm run e2e            # E2E on Pixel 5 (Chromium) + iPhone 13 (WebKit) emulation
```

## Layout

| Path | What |
|---|---|
| `src/domain/` | Pure business rules (money, discounts, tax, time, reports, CSV, backup/merge, slip). No React/Dexie. |
| `src/data/` | Dexie schema + repositories + live-query hooks. The only place that touches IndexedDB. |
| `src/ui/` | React screens and components. |
| `e2e/` | Playwright specs, incl. two-phone merge, backup→restore, offline. |
| `.github/workflows/ci.yml` | lint → unit → e2e → build → deploy (Pages, `main` only). |
