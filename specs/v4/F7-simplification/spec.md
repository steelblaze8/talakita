# F7 — Simplification

## Requirements
- **F7-01 MUST** Remove the **starter-menu template picker** and store-type onboarding. The first launch goes straight to the order screen on Grumpy's, with both menus seeded.
- **F7-02 MUST** Remove the Milktea and Carinderia template files and the "Add from template" action. Keep the template **schema/validator** only if it's used to validate `seed-menu-v4.json`.
- **F7-03 MUST** Keep: product options, Senior/PWD, void, day close, backup/restore, CSV export, menu file import/export, CSV menu import (moved to Settings → Advanced), offline, update prompt, E8 branding, E9 sync (still optional and signed-in only).
- **F7-04 MUST** Remove the multi-phone-only UI from the main screens: hide the per-staff filter and per-device breakdowns unless more than one device has recorded orders. The underlying fields stay.
- **F7-05 MUST** "Check price" badges are not shown for seeded items (they're the owner's real prices).
- **F7-06 SHOULD** First launch shows a one-time tip: "Switch businesses here" pointing at the switcher, and "Pay later orders appear in Unpaid" pointing at the tab. Dismissible, never shown again.

## Notes (Claude Code)
- **No setup screens (F7-01, constitution 2):** the defaults are phone name "Main phone", tax type "Not sure yet" and tax base Gross (overview Q9, confirmed), all changeable in Settings.
- **Restore from a backup** was on the first setup screen. It moves to Settings → Backup (it's already there as "Restore or merge").
- **Template validator (F7-02):** kept, because the seed loader validates `seed-menu-v4.json` with it, in a reduced form for the new seed format.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F7.
- v4.1 (2026-12-04): Q9 defaults confirmed.
