# TalaKita — Enhancement Handoff v2 (E1, E4, E5)

> Saved verbatim from the owner. Note for implementers: the repo was already at
> record schema v2 (OrderItem.lineNo, DECISIONS D31) when this arrived, so the
> "schema version 2" below is implemented as **schema v3** (DECISIONS D36), and
> "GitLab CI" means the repo's GitHub Actions pipeline.

The MVP (milestones 1–10 in `docs/HANDOFF.md`) is already implemented in this repo. This document adds three enhancements:

* E1 – Product options (flavors, sizes, add-ons)
* E4 – End-of-day close (cash count vs recorded sales)
* E5 – Starter menus (templates, custom starter file, CSV import)

How to work

1. Save this file as `docs/HANDOFF_v2.md`.
2. Before writing code, read `docs/HANDOFF.md`, `CLAUDE.md`, `docs/DECISIONS.md` and the existing `src/domain`, `src/data` and test structure. Follow the existing conventions (integer centavos, pure domain module, repository layer, banned UI words, Asia/Manila time).
3. All existing unit and E2E tests must keep passing. Add new tests alongside.
4. Build in the order in §5. Pause and summarize for the owner after each milestone.
5. Record any [Claude Code: choose] decision in `docs/DECISIONS.md`.

## 1. Schema version 2 (do this first)

One Dexie version bump covers all three enhancements.

```ts
// Product — new fields
optionGroups: OptionGroup[];      // default [] (simple product)
needsPriceReview: boolean;        // default false (E5)
templateKey?: string;             // e.g. "milktea/okinawa" — stable key for template dedupe (E5)

interface OptionGroup {
  id: string;                     // UUID
  name: string;                   // "Size", "Flavor", "Add-ons"
  required: boolean;
  multi: boolean;                 // false = choose exactly one; true = choose zero or more
  sortOrder: number;
  options: Option[];
}
interface Option {
  id: string;                     // UUID
  name: string;                   // "700ml"
  priceDeltaCentavos: number;     // integer, >= 0
  isDefault?: boolean;
  active: boolean;                // soft-hide, never delete
}

// OrderItem — new fields
selectedOptions: SelectedOption[]; // default [] — SNAPSHOT at time of sale
displayName: string;               // "Milktea – Okinawa, 700ml, Pearls"; default = productName

interface SelectedOption {
  groupName: string;               // snapshot
  optionName: string;              // snapshot
  priceDeltaCentavos: number;      // snapshot
}

// New table (E4)
interface DayClose {
  id: string;                      // UUID
  deviceId: string;
  staffName: string;
  businessDate: string;            // "YYYY-MM-DD" in Asia/Manila
  startingCashCentavos: number;    // default 0
  expectedSalesCentavos: number;   // snapshot at close time
  expectedCashCentavos: number;    // startingCash + expectedSales
  countedCashCentavos: number;
  varianceCentavos: number;        // counted - expected (negative = short)
  denominations?: Record<string, number>; // e.g. {"1000": 2, "500": 1, "coins": 4550} — optional
  note?: string;
  supersedesId?: string;           // set when re-closing the same day
  createdAt: string;
  updatedAt: string;
}
```

Migration requirements

* Dexie `version(2)` upgrade: set `optionGroups: []`, `needsPriceReview: false` on all products; set `selectedOptions: []` and `displayName = productName` on all order items; create `dayCloses`.
* Backup format bumps to `schemaVersion: 2` and includes `dayCloses`.
* Importing a v1 backup must still work: migrate it forward in memory before merging. Rejecting newer-than-app backups stays as is.
* Merge rule is unchanged: upsert by `id`, later `updatedAt` wins. It applies to `dayCloses` too.
* Tests: open a v1 database and confirm the upgrade; import a v1 backup into a v2 app; round-trip a v2 backup.

## 2. E1 – Product options

### 2.1 Pricing rule

* Unit price = product base price + sum of selected options' `priceDeltaCentavos`.
* Size is modelled as a choose-one group with deltas from the base, e.g. Milktea base ₱89.00; Size: 500ml +₱0, 700ml +₱20.
* Line total = unit price × qty. The Senior/PWD 20% discount applies to the full line total, options included, with the existing per-line half-up rounding.
* Stored order items keep the snapshot. Editing an option's price never changes past orders.

### 2.2 Validation (domain function, fully tested)

* Required choose-one group: exactly one active option selected.
* Optional choose-one group: zero or one.
* Choose-several group: zero or more, no duplicates.
* Hidden (`active: false`) options can't be selected for new orders.
* A product with no option groups behaves exactly as before. No regressions to simple products.

### 2.3 Display name

* Format: `<productName> – <option>, <option>, …` in group `sortOrder`, then option order.
* Example: `Milktea – Okinawa, 700ml, Pearls`.
* A product with no selected options shows just `productName`.

### 2.4 Cart line merging (before saving only)

* Lines merge (qty increments) when productId + sorted selected option ids + discountType all match.
* Different options → separate lines.
* Saved orders are never re-merged.

### 2.5 Order screen UX

* Tap a product with option groups → bottom sheet:
  * one section per group, with large chips (radio behaviour for choose-one, toggle for choose-several),
  * defaults preselected (`isDefault`, otherwise nothing for optional groups),
  * live unit price,
  * qty stepper,
  * Add button (disabled until required groups are satisfied; explain what's missing).
* Long-press a product with options → add 1 immediately using defaults. If a required group has no default, open the sheet instead.
* "Repeat last" button on the order screen: adds another of the most recently added line (same product and options). Hidden when the cart is empty.
* Simple products keep the current one-tap behaviour.
* Checkout and the order slip show `displayName`; options can also be listed under the line in smaller text [Claude Code: choose].

### 2.6 Product editor

* Add, edit, reorder and hide option groups and options within a product.
* Per group: name, required toggle, choose-one or choose-several.
* Per option: name, price delta (pesos input → centavos), default toggle (only one default in a choose-one group), hide.
* Preview of the resulting price range ("₱89.00 – ₱129.00").

### 2.7 Reports and export

* New report: Sales by option. For a chosen period, show quantity and net sales per `groupName → optionName` (e.g. Flavor: Okinawa 34 cups ₱3,240.00). Voided orders excluded.
* Sales CSV gets an `options` column: `Size: 700ml; Flavor: Okinawa; Add-ons: Pearls`. Quote properly.
* Senior/PWD log shows `displayName` for discounted items.
* Menu export/import (existing) includes option groups.

### 2.8 Tests

* Unit:
  * price computation (base only; one delta; multiple add-ons),
  * validation for each group type,
  * hidden options rejected,
  * display name ordering,
  * cart merge key,
  * Senior/PWD discount on lines with options,
  * snapshot unaffected by a later price edit,
  * CSV `options` column quoting,
  * sales-by-option aggregation excluding voids.
* Worked example: Milktea base 8900; Size 700ml +2000; Add-on Pearls +1000; qty 2, senior-marked → unit 11900, line 23800, discount 4760, net 19040.
* E2E:
  * tap opens sheet → choose → Add → correct line and price,
  * long-press with defaults,
  * Repeat last,
  * two different flavors create two lines, same flavor merges,
  * Add disabled until a required group is chosen,
  * option price edit leaves history unchanged,
  * simple product still adds in one tap.

## 3. E5 – Starter menus

### 3.1 Templates

* Shipped with the app as versioned JSON in `src/templates/` (bundled so they work offline). One file per store type.
* First templates:
  * Milktea, including option groups for size, flavor and add-ons,
  * Carinderia (rice meals).
  * [Claude Code: choose] whether to stub Coffee, Merienda/Snacks and Bakery as "coming soon" or omit them. Prefer omitting.
* Template schema:

```json
{
  "templateVersion": 1,
  "key": "milktea",
  "name": "Milktea shop",
  "categories": ["Milktea", "Fruit Tea", "Add-ons"],
  "products": [
    {
      "templateKey": "milktea/okinawa",
      "name": "Okinawa Milktea",
      "category": "Milktea",
      "basePrice": "89.00",
      "optionGroups": [
        { "name": "Size", "required": true, "multi": false,
          "options": [ { "name": "500ml", "priceDelta": "0.00", "isDefault": true },
                       { "name": "700ml", "priceDelta": "20.00" } ] },
        { "name": "Add-ons", "required": false, "multi": true,
          "options": [ { "name": "Pearls", "priceDelta": "10.00" },
                       { "name": "Nata", "priceDelta": "10.00" } ] }
      ]
    }
  ]
}
```

* [Claude Code: choose] whether the Milktea template models flavors as separate products (Okinawa Milktea, Wintermelon Milktea) or as one "Milktea" product with a Flavor group. Prefer one product with a Flavor group and keep the example above only as a schema illustration.
* Prices in templates are placeholders. Use plausible round numbers and note in the template file that they are not market data.
* Validate every template against the schema in a unit test (`zod` or a hand-written validator, [Claude Code: choose]).

### 3.2 Onboarding and Products flow

* Onboarding: the "Add products" step becomes "Choose a starter menu": template cards plus Start blank plus Import a menu file.
* Review screen: a checklist of the template's products grouped by category. Each row has a checkbox (default checked), name, and an editable price. Option groups are shown as a summary, with full editing later in the product editor.
* "Use this menu" saves only the checked products. Every product saved from a template gets `needsPriceReview: true` unless its price was edited on the review screen.
* Products screen: add "Add from template" so a seller can add template items later. Dedupe by `templateKey`: an item that already exists is shown as "Already added" and isn't duplicated.

### 3.3 "Check price" badge

* Products with `needsPriceReview: true` show a Check price badge in the Products screen and a subtle dot on the order grid button.
* The badge clears when the seller edits the price or taps "Price is correct".
* A banner on the Products screen shows "N prices to check" while any remain.
* [Claude Code: choose] whether to block selling an unreviewed product. Prefer not blocking, only badging.

### 3.4 Custom starter file

* The owner may prepare a seller's real menu on their own phone and export it. The existing "Share menu" / "Import menu" flow is the mechanism. Make sure it handles option groups, sets `needsPriceReview: false` for imported files, and is reachable from onboarding.

### 3.5 CSV menu import

* Products screen → "Import from CSV". Simple products only in this version. Options are added in the app or via a menu JSON file.
* Columns (header required, case-insensitive): `name, category, price`. Optional `active` (`yes`/`no`).
* Accept UTF-8 with or without BOM, comma separator, quoted fields. Price in pesos (`89`, `89.5`, `89.50`, `₱89.50`, `1,089.00`).
* Show a preview with per-row errors (missing name, invalid price) before saving. Only valid rows are imported.
* Dedupe: if a product with the same name (case-insensitive, trimmed) and category exists, offer Skip or Update price for all duplicates.
* Provide a downloadable sample CSV.

### 3.6 Tests

* Unit:
  * every bundled template passes schema validation,
  * template → products conversion (pesos → centavos, option groups),
  * `needsPriceReview` rules,
  * `templateKey` dedupe,
  * CSV parsing (BOM, quotes, peso formats, bad rows),
  * CSV dedupe Skip and Update.
* E2E:
  * onboarding with the Milktea template, untick 2 items, edit 1 price → only checked items saved, edited one has no badge,
  * Start blank still works,
  * "Add from template" doesn't duplicate,
  * CSV import with one bad row → preview shows the error, valid rows saved,
  * "Price is correct" clears the badge,
  * imported custom menu file has no badges.

## 4. E4 – End-of-day close

### 4.1 Rules

* Payment types aren't tracked yet, so all sales are treated as cash for this feature. State this in the UI ("All sales are counted as cash") and in `docs/DECISIONS.md`. When payment types are added later, only cash sales should count.
* Each phone closes its own day. `expectedSalesCentavos` = sum of `netCentavos` of non-voided orders created on this device for `businessDate` (Asia/Manila).
* `expectedCashCentavos = startingCashCentavos + expectedSalesCentavos`.
* `varianceCentavos = countedCashCentavos − expectedCashCentavos`. Show as Over ₱x, Short ₱x or Balanced.
* Closing does not lock orders. If this device's sales or voids for that date change after a close, show "Sales changed since this day was closed" with a Re-close button. Re-closing creates a new `DayClose` with `supersedesId` pointing to the previous one, and history keeps both.
* A close can be done for today or a past date (default today). Future dates are not allowed.

### 4.2 UX

* Entry points: Reports → Close day, and an optional reminder banner after 8:00 PM Manila time if today isn't closed [Claude Code: choose] the exact time, or make it a setting.
* Close screen:
  * date picker,
  * starting cash (prefilled with the last close's starting cash, editable),
  * expected sales (read-only, with order count),
  * counted cash, entered either directly or with an optional denomination counter: rows for ₱1000, 500, 200, 100, 50, 20, plus a coins amount field (₱20 coins can go in coins), with a live total,
  * variance,
  * note (optional, prompted when variance is not zero),
  * Save close.
* Close history list: date, staff/phone, expected, counted, variance, and a "re-closed" marker. Tapping an entry shows details.
* Daily summary shows the close status for that date ("Closed by Ana's phone · Short ₱20.00").
* After merging another phone's backup, the daily summary shows each device's close separately plus a combined line (sums of expected, counted and variance).

### 4.3 Export

* New CSV: `talakita-day-closes-<range>.csv` with columns date, staff, device, starting_cash, expected_sales, expected_cash, counted_cash, variance, note, superseded (yes/no), closed_at.
* `dayCloses` are included in the JSON backup and merge.

### 4.4 Tests

* Unit:
  * expected sales per device and date (other devices' orders excluded, voids excluded, Manila day boundary),
  * variance sign and labels,
  * denomination total,
  * "changed since close" detection,
  * re-close supersede chain,
  * combined multi-device summary,
  * CSV columns.
* Worked example: starting cash ₱500.00, today's sales on this device ₱3,240.00 (one voided ₱120.00 order excluded), counted ₱3,720.00 → expected ₱3,740.00, variance −₱20.00 ("Short ₱20.00").
* E2E:
  * record sales → close day with the denomination counter → history shows correct variance,
  * void after close → "Sales changed" banner → re-close → both records visible, latest shown as current,
  * two-phone merge shows separate and combined closes,
  * closing a past date works and a future date is blocked.

## 5. Build order (milestones)

1. Schema v2 + migrations + backup v1→v2 import (§1), with tests. All existing tests are still green.
2. E1 domain + unit tests (§2.1–2.4, §2.7 aggregation and CSV).
3. E1 UI: bottom sheet, long-press, Repeat last, product editor, reports, E2E.
4. E5: templates and validator, onboarding and review screen, Check price badge, Add from template, CSV import, E2E.
5. E4: domain + tests, close screen, history, summary integration, CSV, E2E.
6. Regression pass: full unit and E2E suite green in GitLab CI, deploy to Pages, then update `docs/DECISIONS.md` and the CHANGELOG [Claude Code: choose] format.

## 6. Out of scope for this handoff

* E2 Bluetooth printing and E3 share slip as image (keep `printStatus` untouched).
* Payment types.
* Setup links / QR codes that pre-fill a menu.
* Options in CSV import.
* More templates beyond Milktea and Carinderia.

## 7. Still-open owner items (don't block on these)

* O1: tax base, gross vs net of Senior/PWD discounts (bookkeeper).
* O2: required Senior/PWD log fields.
* O3: TalaKita domain and trademark check.
* O4: which phones the seller and staff use.
