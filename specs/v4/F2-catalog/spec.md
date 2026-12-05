# F2 — Catalog (shared products, per-business price and availability)

## Requirements
- **F2-01 MUST** Products are a single shared table. Each product has, **per business**, `available: boolean` and `priceCentavos`. A product is shown on a business's menu only if it's available there.
- **F2-02 MUST** Option groups (sizes, flavors, add-ons) stay as in v2 and are **shared across businesses** (same deltas). The unit price is the business base price plus the selected option deltas.
- **F2-03 MUST** Both menus from `seed-menu-v4.json` are present on first launch **and** after upgrading from v3, with no manual steps. Seeding is idempotent and keyed by `key` (stored as `templateKey`). The existing stall products (`seed/*`) are matched, not duplicated.
- **F2-04 MUST** Seeding never overwrites a product the user has edited or hidden.
- **F2-05 MUST** Categories are per business and ordered as in the seed. The order screen shows an **All** tab first, then the categories that have at least one available product.
- **F2-06 MUST** Products show an optional `icon` (emoji) on the grid tile, plus name and current-business price. A product with options shows the starting price ("from ₱69").
- **F2-07 MUST** Same-name products in different categories (e.g. "Dark Choco" in Classic Coffee and Milk Tea) are distinguishable everywhere. In the cart, slip, history and CSV, the display name includes the category when the name isn't unique on that business's menu: "Dark Choco (Milk Tea) – 700mL".
- **F2-08 MUST** **Manual add/edit product:** name, category (pick an existing one or type a new one), icon (optional), and **per business**: "Sold at Grumpy's?" with price, and "Sold at Food Stall?" with price. At least one business is required. Option groups are edited as in v2.
- **F2-09 MUST** The add-product form opens with the **current business pre-ticked**.
- **F2-10 SHOULD** A **search** field on the order screen filters the current business's menu by name (case- and accent-insensitive, so "pina" matches "Piña").
- **F2-11 MUST** Hiding a product on one business doesn't affect the other.

## Acceptance
```gherkin
Scenario: [F2-03] menus available on first launch
  Given a fresh install
  When the app opens
  Then "Grumpy's" shows 37 products in categories Breakfast, Classic Coffee, Coffee Pro, Milk Tea, Non Coffee, Others
  And "Food Stall" shows 5 products in Drinks, Food

Scenario: [F2-02] option price on a business
  Given "Grumpy's" is active
  When I add "Strawberry Milk Latte" with size "700mL"
  Then the line price is ₱115.00

Scenario: [F2-08] manually add a product sold at both businesses
  When I add "Iced Tea" in category "Others" sold at Grumpy's for ₱45 and at Food Stall for ₱50
  Then "Iced Tea ₱45.00" appears on Grumpy's
  And "Iced Tea ₱50.00" appears on Food Stall
```

## Worked examples (unit tests)
- Grumpy's Strawberry Milk Latte 700mL → 7900 + 3600 = **11500**.
- Grumpy's Spanish Latte 700mL → 6900 + 1000 = **7900**.
- Food Stall Lemon Flavored → 8000 + 2000 = **10000**.
- Grumpy's "Dark Choco" (Milk Tea) 500mL → "Dark Choco (Milk Tea) – 500mL". Food Stall has no duplicates, so names appear as-is.

## Notes (Claude Code)
- **Seed keys match today's phones.** The Quesadilla is `seed/quesadilla` in both the old stall seed and `seed-menu-v4.json` (changed at Gate 1, overview Q8), so upgrading never duplicates it.
- **"Edited" (F2-04)** means the user changed it after it was seeded (`updatedAt > createdAt`) or hid it. Such products keep their values when the seed runs again; only missing products are added.
- **When a fresh phone is seeded (F2-03, v4.2):** when setup finishes, and right after "Restore from a backup". Not when the database is created: a restored older backup may hold the stall products under other ids, and only `templateKey` matching avoids duplicates.
- **A new category typed in the form (F2-08)** is added at the end of each business's category list where the product is sold.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F2 and §5 examples 1–2.
- v4.1 (2026-12-04): seed-key note updated after Q8.
- v4.2 (2026-12-05): when a fresh phone is seeded (owner request: menus ready with no download or import).
