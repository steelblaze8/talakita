# F7 — Simplification

## Requirements
- **F7-01 MUST** Remove the **starter-menu template picker** and store-type onboarding. The first launch goes straight to the order screen on Grumpy's, with both menus seeded.
- **F7-02 MUST** Remove the Milktea and Carinderia template files and the "Add from template" action. Keep the template **schema/validator** only if it's used to validate `seed-menu-v4.json`.
- **F7-03 MUST** Keep: product options, Senior/PWD, void, day close, backup/restore, CSV export, menu file import/export, CSV menu import (moved to Settings → Advanced), offline, update prompt, E8 branding, E9 sync (still optional and signed-in only).
- **F7-04 MUST** Remove the multi-phone-only UI from the main screens: hide the per-staff filter and per-device breakdowns unless more than one device has recorded orders. The underlying fields stay.
- **F7-05 MUST** "Check price" badges are not shown for seeded items (they're the owner's real prices).
- **F7-06 SHOULD** First launch shows a one-time tip: "Switch businesses here" pointing at the switcher, and "Pay later orders appear in Unpaid" pointing at the tab. Dismissible, never shown again.

## Notes (Claude Code)
- **No setup screens (F7-01, constitution 2):** on first launch the app saves the defaults without asking: business name "Grumpy's" (the first business), phone name "Main phone", tax type "Not sure yet" and tax base Gross (overview Q9, confirmed). It seeds both menus at the same time (v4.2 seeding) and opens the order screen on Grumpy's. Everything is changeable in Settings.
- **Restore from a backup** was on the first setup screen. It moves to Settings → "Restore or merge". On a phone still on those first-launch defaults (nothing in Settings changed yet), restoring a full backup also takes the backup's business name, phone name and tax settings, as setup's restore did (v4.1).
- **Template validator (F7-02, v4.1):** removed with the templates. The seed loader validates `seed-menu-v4.json` with its own `parseSeedMenu`, so the validator isn't needed. The interim seller seed (`seed-menu.json`, D41) goes too. The Milktea and stall files stay only as E2E fixtures, standing for menus older phones already have, so the "Check price" behaviour is still tested.
- **CSV menu import (F7-03):** moves from Products to a Settings → Advanced section. Menu file import/export stays on Products.
- **Multi-phone UI (F7-04):** the History phone filter, the Reports "By phone" table and the "All phones" close line already show only with more than one phone. Tests pin that down for one phone and two.
- **First-launch tips (F7-06):** two dismissible notes, "Switch businesses here" under the switcher and "Pay later orders appear in Unpaid" above the bottom bar. Each has **Got it**; dismissing is saved in `deviceSettings.tipsShown` (this phone only), so they never come back. A phone upgrading to v4 sees them once too.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F7.
- v4.1 (2026-12-04): Q9 defaults confirmed.
- v4.2 (2026-12-05): notes on first launch, restore on default settings, removing the validator, CSV import location, multi-phone UI and the tips, T13.
