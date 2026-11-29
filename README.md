# TalaKita

**Sales Tracker for small food sellers. _I-tala ang kita._** Your digital listahan.

Offline-first, mobile-first PWA for a small non-VAT Philippine food seller: record sales in ≤ 3 taps, apply Senior
Citizen / PWD discounts to marked items, see daily totals and a quarterly tax estimate, and back up / merge data
between two phones. Since v0.3.0 it also has product options (sizes, flavors, add-ons), starter menus with CSV import, and an
end-of-day cash close; v0.4.0 adds the − / + Repeat-last stepper with Undo and an About section. Not a BIR-accredited system; order slips are not official receipts/invoices.

**Live:** https://steelblaze8.github.io/talakita/ (deployed from `main` by GitHub Actions after all tests pass)

- Spec: [docs/HANDOFF.md](docs/HANDOFF.md) + [docs/HANDOFF_v2.md](docs/HANDOFF_v2.md) + [docs/HANDOFF_v3.md](docs/HANDOFF_v3.md) · Changes: [CHANGELOG.md](CHANGELOG.md) · Decisions: [docs/DECISIONS.md](docs/DECISIONS.md) · Conventions: [CLAUDE.md](CLAUDE.md)

## Develop

```sh
npm ci
npm run dev            # local dev server
npm test               # unit tests (Vitest): src/domain + src/data
npm run test:coverage  # with 90% thresholds
npm run lint           # ESLint (incl. architecture import rules)
npm run typecheck
npm run e2e:install    # one-time: Playwright browsers
npm run e2e            # E2E on Pixel 7 (Chromium) + iPhone 14 (WebKit) emulation; --grep @smoke for the PR set
```

## Layout

| Path | What |
|---|---|
| `src/config/brand.ts` | App name, tagline, developer, © and contact: the only place they're written (a unit test enforces it). |
| `src/domain/` | Pure business rules (money, discounts, options, tax, time, reports, CSV, backup/merge, slip, starter menus, day close). No React/Dexie. |
| `src/templates/` | Bundled starter menus (JSON, validated by a unit test). Prices are placeholders. |
| `src/data/` | Dexie schema + repositories + live-query hooks. The only place that touches IndexedDB. |
| `src/ui/` | React screens and components. |
| `e2e/` | Playwright: page objects (`pages/`, `components/`), fixtures, builders, and `specs/<feature>/` tagged `@smoke` / `@regression`. |
| `.github/workflows/ci.yml` | lint → unit → e2e (`@smoke` on PRs, all on `main`) → build → deploy (Pages, `main` only). |

## Licence

Proprietary, all rights reserved: see [LICENSE](LICENSE). The repository is public only so GitHub Pages can host the app on the free plan; that grants no rights to the code.
