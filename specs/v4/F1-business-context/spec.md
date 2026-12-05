# F1 — Business context

Two businesses, one app. The current business is always visible and every order belongs to exactly one (constitution 5).

## Requirements
- **F1-01 MUST** The app has exactly two businesses, seeded from `seed-menu-v4.json` (`grumpys`, `stall`), each with `label`, `fullName`, `color`, `sortOrder`.
- **F1-02 MUST** The order screen shows a **business switcher** at the top (segmented control: `Grumpy's | Food Stall`), using each business's colour. The active business is unmistakable (filled colour plus label).
- **F1-03 MUST** Switching business swaps the visible menu, prices and categories **immediately**, without a page reload.
- **F1-04 MUST** The app reopens on the **last used business**.
- **F1-05 MUST** Switching business while the cart has items asks: "Clear cart and switch to Food Stall?" with **Keep cart** / **Clear & switch**. A cart never mixes businesses.
- **F1-06 MUST** Every order stores `businessId`. The slip, history rows, unpaid rows and reports show the business label with its colour.
- **F1-07 SHOULD** Labels, full names and colours can be edited in Settings → Businesses. Adding or removing businesses is out of scope.

## Acceptance
```gherkin
Scenario: [F1-03] switching business swaps menu and prices
  Given the app is on "Grumpy's"
  When I tap "Food Stall" in the business switcher
  Then I see "Piña Colada ₱130.00"
  And I do not see "Beef Tapa"

Scenario: [F1-05] switching with a non-empty cart
  Given the cart has 2 items for "Grumpy's"
  When I tap "Food Stall"
  Then I am asked "Clear cart and switch to Food Stall?"
  When I choose "Keep cart"
  Then the active business is still "Grumpy's" and the cart still has 2 items

Scenario: [F1-04] reopen on last used business
  Given I last used "Food Stall"
  When I reload the app
  Then the active business is "Food Stall"
```

## Notes (Claude Code)
- **Last used business** is phone-only (`DeviceSettings.lastBusinessId`), so two phones can be on different businesses.
- **The slip's business name:** the old single `businessName` setting is replaced by each business's `fullName` (design §3.1). See overview Q9.
- **Colours:** the two seed colours (#B45309, #0F766E) must keep readable white text in the switcher. Checked by the existing contrast rules; noted in design.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F1.
