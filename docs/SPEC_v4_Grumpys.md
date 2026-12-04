# TalaKita v4 — Grumpy's Refactor (Spec-Driven)

TalaKita is being refocused from a product to sell into a **personal tool for the owner's two businesses**:

| id | Label | Full name | Menu |
|---|---|---|---|
| `grumpys` | Grumpy's | Grumpy's All Day Breakfast | 37 items (breakfast, coffee, milk tea, non-coffee, others) |
| `stall` | Food Stall | Grumpy's Food Stall | 5 items (the interim seed menu) |

**Goals:** keep it simple, make taking and saving orders fast, support **pay-later (unpaid) orders**, and have both real menus available immediately, while still allowing products to be added by hand.

Already in place and kept: MVP, v2 (product options, end-of-day close), v3 (E7 page objects, E6 Repeat-last stepper, E8 branding), E9 (Dexie Cloud sync).

**Attached:** `seed-menu-v4.json`, both businesses' menus in seed format.

---

## 0. Spec-driven workflow (follow strictly)

1. **Create the spec files first** from this document, in this layout:
   ```
   specs/
     constitution.md                  # §1
     v4/
       overview.md                    # this intro + §8 open questions
       F1-business-context/spec.md
       F2-catalog/spec.md
       F3-order-taking/spec.md
       F4-unpaid-orders/spec.md
       F5-reports-close/spec.md
       F6-data-migration-sync/spec.md
       F7-simplification/spec.md
       design.md                      # §3
       tasks.md                       # §4
       traceability.md                # requirement → test map, generated or maintained
   ```
2. **Gate 1 — spec review:** stop and ask the owner to review the specs. Don't write code until they approve. Open questions (§8) may be answered at this point.
3. **Implement tasks in `tasks.md` order.** For each task:
   1. Write or extend the tests for the requirement IDs it covers (unit for domain, E2E for UI) and see them fail.
   2. Implement until they pass.
   3. Tick the task and update `traceability.md`.
4. **Every test title starts with its requirement ID(s)**, e.g. `test('[F4-03] marking an unpaid order paid records today as paidAt', …)`. Add a small script (`npm run trace`) that fails CI if any `MUST` requirement in `specs/v4/**/spec.md` has no test referencing its ID.
5. **Spec changes come first.** If implementation reveals that a requirement is wrong, update the spec (with a short changelog line at the bottom of that spec) before changing code.
6. **Gate 2 — after F3 + F4 are done:** pause for the owner to try order taking and pay-later on a real phone.
7. Record decisions in `docs/DECISIONS.md` as before.

Requirement keywords: **MUST** (required, has a test), **SHOULD** (do unless there's a good reason not to; note it if skipped), **MAY** (optional).

---

## 1. Constitution (`specs/constitution.md`)

1. **Offline-first:** every action works without internet. Saving never waits for sync.
2. **Simplicity:** a typical paid order takes ≤ 4 taps from an empty cart; a pay-later order ≤ 5 including the customer name. No setup screens before the first sale.
3. **Money is integer centavos;** pesos only at UI and export edges.
4. **Records are trustworthy:** unpaid orders may be edited, **paid orders are locked**, and any order can be voided only with a reason. Nothing is ever hard-deleted.
5. **Business is always explicit:** every order belongs to exactly one business, and the current business is always visible.
6. **Domain logic is pure and tested** in `src/domain`. Data access goes through `src/data`. Sync goes only through `src/sync`.
7. **Tests follow the E7 rules:** locators in page objects, assertions in specs, fixtures, tags, no sleeps.
8. **Positioning unchanged:** a "Sales Tracker", not a POS. Slips say "This is not an official receipt/invoice."
9. **Brand values only from `src/config/brand.ts`** (E8).

---

## 2. Feature specs

### F1 — Business context

**Requirements**
- **F1-01 MUST** The app has exactly two businesses, seeded from `seed-menu-v4.json` (`grumpys`, `stall`), each with `label`, `fullName`, `color`, `sortOrder`.
- **F1-02 MUST** The order screen shows a **business switcher** at the top (segmented control: `Grumpy's | Food Stall`), using each business's colour. The active business is unmistakable (filled colour plus label).
- **F1-03 MUST** Switching business swaps the visible menu, prices and categories **immediately**, without a page reload.
- **F1-04 MUST** The app reopens on the **last used business**.
- **F1-05 MUST** Switching business while the cart has items asks: "Clear cart and switch to Food Stall?" with **Keep cart** / **Clear & switch**. A cart never mixes businesses.
- **F1-06 MUST** Every order stores `businessId`. The slip, history rows, unpaid rows and reports show the business label with its colour.
- **F1-07 SHOULD** Labels, full names and colours can be edited in Settings → Businesses. Adding or removing businesses is out of scope.

**Acceptance (examples)**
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

---

### F2 — Catalog (shared products, per-business price and availability)

**Requirements**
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

**Acceptance (examples)**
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

---

### F3 — Order taking

**Requirements**
- **F3-01 MUST** Core flow: tap products on the grid → bottom cart bar (count and total) → tap to open **Review**.
- **F3-02 MUST** Review shows: business label, lines (with E6 stepper/qty controls), Senior/PWD control (unchanged rules), totals, an optional **Customer** field, and two primary buttons: **Pay later** and **Paid**.
- **F3-03 MUST** **Customer field:** free text (e.g. "Ate Joy", "Table 2"), with suggestions from labels used in the last 30 days (any business), most recent first, matched case-insensitively.
- **F3-04 MUST** **Paid:** opens a payment sheet with cash-received input, quick chips (**Exact**, ₱100, ₱200, ₱500, ₱1000), live change, and **Done**. Cash is optional: Done with no amount entered records the order as paid with no cash amount. Cash below the total is blocked with a clear message.
- **F3-05 MUST** On Paid, the order is saved with `paymentStatus: 'paid'`, `paidAt = now`, `createdAt = now`, the cash and change if entered, and is locked (F4-08).
- **F3-06 MUST** **Pay later:** requires a customer label. If the field is empty, a small prompt "Who will pay later?" appears with the field focused and suggestions. The order saves as `paymentStatus: 'unpaid'`, with no cash entry.
- **F3-07 MUST** After saving (either way): a short confirmation ("Saved · Unpaid · Ate Joy · ₱238.00", or "Saved · Paid · Change ₱62.00"), the cart clears, and the app returns to the grid on the same business. Viewing the slip is a link in the confirmation, not a forced step.
- **F3-08 MUST** Tap counts: a one-item paid order without cash entry takes ≤ 4 taps (item → cart bar → Paid → Done). A pay-later order with a suggested customer takes ≤ 5.
- **F3-09 MUST** The slip shows the business full name, customer label (if any), and a clear **PAID** or **UNPAID** status, plus the existing footer lines.

**Acceptance (examples)**
```gherkin
Scenario: [F3-06] pay later requires a customer
  Given the cart has "Beef Tapa" on "Grumpy's"
  And the customer field is empty
  When I tap "Pay later"
  Then I am asked "Who will pay later?"
  When I enter "Ate Joy" and confirm
  Then an unpaid order of ₱109.00 for "Ate Joy" at "Grumpy's" is saved
  And the Unpaid badge shows 1

Scenario: [F3-04] paid with cash and change
  Given the cart total is ₱138.00
  When I tap "Paid" and choose "₱200"
  Then change shows ₱62.00
  When I tap "Done"
  Then a paid order with cash ₱200.00 and change ₱62.00 is saved

Scenario: [F3-04] paid without entering cash
  When I tap "Paid" and then "Done" without entering cash
  Then a paid order with no cash amount is saved
```

---

### F4 — Unpaid orders

**Requirements**
- **F4-01 MUST** A bottom-nav **Unpaid** tab with a badge showing the number of unpaid, non-voided orders across both businesses.
- **F4-02 MUST** The Unpaid list is **grouped by customer label** (case-insensitive, trimmed) and sorted by oldest unpaid order first. Each group shows the customer, total owed, order count, and the age of the oldest order ("2 hrs", "yesterday", "3 days"). Each order row shows business (with colour), time, items summary and amount.
- **F4-03 MUST** Business filter chips: **All** (default) | Grumpy's | Food Stall.
- **F4-04 MUST** **Mark paid** (single order): opens the F3-04 payment sheet. On Done, it sets `paymentStatus: 'paid'` and `paidAt = now` (**today**, even for older orders), plus cash/change if entered.
- **F4-05 MUST** **Pay all** for a customer group: one payment sheet for the group total. On Done, all orders in the group are marked paid with the same `paidAt` and a shared `paymentGroupId`. Cash and change are stored on the payment group and shown on each order's slip as "Paid together with 2 other orders".
- **F4-06 MUST** **Add/edit items while unpaid:** "Edit order" opens the order screen in **edit mode** for that order's business, with a banner "Editing Ate Joy's order · ₱238.00 · Cancel". Changes are saved with **Save changes**. Lines can be added, quantities changed, and lines removed. Senior/PWD marks can be changed.
- **F4-07 MUST** Editing changes `updatedAt` and keeps `createdAt`. Removed items are soft-removed (`removed: true`) so sync and merge stay safe. An unpaid order can't be emptied: removing its last line asks to **Void order** instead.
- **F4-08 MUST** **Paid orders are locked:** no item edits or payment changes. Only **Void** (with reason) is allowed, as before.
- **F4-09 MUST** **Void** works on unpaid orders too, with a required reason and quick picks: "Cancelled", "Mistake", "Customer didn't pay". Voided orders leave the Unpaid list and totals.
- **F4-10 MUST** **Change customer** on an unpaid order (fix a typo or merge names) updates the label and regroups.
- **F4-11 SHOULD** From the Unpaid list, a long-press on a customer group offers "Copy summary" (customer, orders, items, total) to paste into Messenger.
- **F4-12 MUST** Orders for a customer label on **different businesses** appear in the same group under All, but **Pay all** works per business (the payment sheet lists the businesses and their subtotals, and marks orders paid per business with separate payment groups), so cash per business stays correct.

**Acceptance (examples)**
```gherkin
Scenario: [F4-04] paying yesterday's unpaid order counts as collected today
  Given an unpaid order of ₱150.00 for "Kuya Ben" created yesterday at "Food Stall"
  When I mark it paid today with exact cash
  Then its paidAt is today
  And today's "Collected" for Food Stall includes ₱150.00
  And yesterday's "Sold" for Food Stall still includes ₱150.00

Scenario: [F4-06] add items to an unpaid order
  Given an unpaid order for "Ate Joy" with "Okinawa 500mL"
  When I open it and tap "Edit order"
  And I add "Beef Tapa"
  And I tap "Save changes"
  Then the order total is ₱178.00 and it is still unpaid

Scenario: [F4-08] paid orders cannot be edited
  Given a paid order
  When I open it
  Then there is no "Edit order" action
  And "Void" is available
```

---

### F5 — Reports and end-of-day close

**Definitions (domain)**
- **Sold (period):** sum of `netCentavos` of non-voided orders **created** in the period, paid or unpaid.
- **Collected (period):** sum of `netCentavos` of non-voided orders **paid** (`paidAt`) in the period.
- **Unpaid (now):** sum of `netCentavos` of non-voided unpaid orders, regardless of date.

**Requirements**
- **F5-01 MUST** The daily summary shows **Sold**, **Collected** and **Unpaid now**, each per business plus an **All** total, along with order counts, discounts and voids as before.
- **F5-02 MUST** Business selector on Reports: All | Grumpy's | Food Stall (defaults to All).
- **F5-03 MUST** The quarterly tax estimate is **combined across both businesses** (one tax registration) and uses **Sold**, i.e. sales recognized when the order was created, paid or not. The existing regime and base settings stay.
- **F5-04 MUST** **End-of-day close is per business** (separate cash boxes; see §8 Q4). Expected cash = starting cash + **Collected** today for that business. Closing a business doesn't close the other.
- **F5-05 MUST** The close screen shows "N unpaid orders · ₱X still owed" for that business as information, not as a shortfall.
- **F5-06 MUST** Existing day-close records (pre-v4) are kept and shown with the business they're migrated to (F6-03).
- **F5-07 MUST** Senior/PWD log, sales-by-option report and CSV exports gain a `business` column and respect the business selector.
- **F5-08 MUST** The orders CSV adds `business, customer, payment_status, paid_at, payment_group_id`. The sales (line) CSV adds `business`.
- **F5-09 SHOULD** An **Unpaid CSV** export (customer, business, created_at, items, amount).

**Acceptance (examples)**
```gherkin
Scenario: [F5-01] sold vs collected vs unpaid
  Given today at Grumpy's: paid orders ₱300.00, unpaid orders ₱120.00
  And an order from yesterday ₱80.00 was paid today
  Then Grumpy's today shows Sold ₱420.00, Collected ₱380.00, Unpaid now ₱120.00

Scenario: [F5-04] close uses collected, not sold
  Given starting cash ₱500.00 and Collected today ₱380.00 at Grumpy's
  When I count ₱880.00
  Then the close shows Expected ₱880.00 and "Balanced"
```

---

### F6 — Data model, migration, sync and backup

**Requirements**
- **F6-01 MUST** Schema **v4**, a new Dexie version with migrations (see design §3.1).
- **F6-02 MUST** Migration of existing products: for every product, `prices.stall = old priceCentavos`, `available.stall = true`, `available.grumpys = false`. Then run the seed (F2-03), which adds the Grumpy's items and matches existing `seed/*` products by key.
- **F6-03 MUST** Migration of existing orders: `businessId = 'stall'`, `paymentStatus = 'paid'`, `paidAt = createdAt`, `customerLabel = undefined`. Existing day closes get `businessId = 'stall'`.
- **F6-04 MUST** JSON backup `schemaVersion: 4` includes businesses, product per-business prices, payment fields and payment groups. **v1–v3 backups still import** (migrate forward in memory using the F6-02/F6-03 rules).
- **F6-05 MUST** Merge/sync rule unchanged: upsert by id, newer `updatedAt` wins. Order edits while unpaid and soft-removed items must survive sync between two contexts (FakeAdapter tests).
- **F6-06 MUST** Synced: `businesses`, products (with per-business prices), orders (with payment fields and customer label), order items, payment groups, day closes. Beneficiaries stay local-only (E9 rule).
- **F6-07 MUST** Customer labels are **not** personal ID data and are allowed to sync. The privacy note on the About screen mentions that customer names you type are stored and synced.

---

### F7 — Simplification

**Requirements**
- **F7-01 MUST** Remove the **starter-menu template picker** and store-type onboarding. The first launch goes straight to the order screen on Grumpy's, with both menus seeded.
- **F7-02 MUST** Remove the Milktea and Carinderia template files and the "Add from template" action. Keep the template **schema/validator** only if it's used to validate `seed-menu-v4.json`.
- **F7-03 MUST** Keep: product options, Senior/PWD, void, day close, backup/restore, CSV export, menu file import/export, CSV menu import (moved to Settings → Advanced), offline, update prompt, E8 branding, E9 sync (still optional and signed-in only).
- **F7-04 MUST** Remove the multi-phone-only UI from the main screens: hide the per-staff filter and per-device breakdowns unless more than one device has recorded orders. The underlying fields stay.
- **F7-05 MUST** "Check price" badges are not shown for seeded items (they're the owner's real prices).
- **F7-06 SHOULD** First launch shows a one-time tip: "Switch businesses here" pointing at the switcher, and "Pay later orders appear in Unpaid" pointing at the tab. Dismissible, never shown again.

---

## 3. Design (`specs/v4/design.md`)

### 3.1 Data model changes (v4)
```ts
interface Business {            // synced
  id: 'grumpys' | 'stall' | string;
  label: string; fullName: string; color: string; sortOrder: number;
  categories: string[];         // ordered
  createdAt: string; updatedAt: string;
}

// Product (changed)
interface Product {
  id: string;
  templateKey?: string;         // seed key, for idempotent seeding
  name: string;
  category: string;             // must exist in the business's categories where available
  icon?: string;
  perBusiness: Record<string, { available: boolean; priceCentavos: number }>;
  optionGroups: OptionGroup[];  // unchanged, shared
  active: boolean;              // global hide (rare); per-business hide via available
  needsPriceReview: boolean;    // false for seeded items
  sortOrder: number;
  createdAt: string; updatedAt: string;
}
// priceCentavos (old single price) removed after migration.

// Order (changed)
interface Order {
  // ...existing fields
  businessId: string;
  customerLabel?: string;
  paymentStatus: 'unpaid' | 'paid';
  paidAt?: string;
  paymentGroupId?: string;
  cashReceivedCentavos?: number;   // single-order payments; group payments store on PaymentGroup
  changeCentavos?: number;
}

// OrderItem (changed)
interface OrderItem {
  // ...existing fields
  removed?: boolean;               // soft-remove while unpaid
}

interface PaymentGroup {           // synced
  id: string;
  businessId: string;
  orderIds: string[];
  totalCentavos: number;
  cashReceivedCentavos?: number;
  changeCentavos?: number;
  paidAt: string;
  createdAt: string; updatedAt: string;
}

// DayClose (changed): + businessId
// DeviceSettings (local): + lastBusinessId, + tipsShown
```

### 3.2 Domain functions (pure, `src/domain`)
- `menuFor(products, businessId)` → available products, sorted by category order, then `sortOrder`.
- `unitPrice(product, businessId, selectedOptions)`.
- `displayName(product, selectedOptions, menu)`, including category disambiguation (F2-07).
- `computeOrder(lines, businessId, settings)`. Existing discount rules are unchanged.
- `canEdit(order)` → unpaid and not voided.
- `applyEdit(order, items, changes)` → new items with soft-removes and recalculated totals.
- `markPaid(order, { cash?, now })`, `payGroup(orders, { cash?, now })` (groups per business, F4-12).
- `groupUnpaid(orders, filter)` → customer groups (F4-02).
- `sold(orders, period, businessId?)`, `collected(orders, period, businessId?)`, `unpaidNow(orders, businessId?)`.
- `expectedCash(close, orders)` using collected (F5-04).
- `customerSuggestions(orders, now)`.
- Time helpers stay Asia/Manila.

### 3.3 UI structure
- Bottom nav: **Order** · **Unpaid (badge)** · **History** · **Reports** · **More** (Products, Settings, Backup, About).
- Order screen: business switcher → search (F2-10) → category tabs (All first) → grid → E6 stepper → cart bar.
- Review screen → payment sheet (Paid) or customer prompt (Pay later).
- Edit mode: the same order screen with a banner and **Save changes** replacing the cart bar action.

### 3.4 Test organization (E7)
- New page objects: `BusinessSwitcher` (component), `ReviewPage`, `PaymentSheet` (component), `CustomerPrompt` (component), `UnpaidPage`, `EditOrderBanner` (component).
- Fixtures: `withUnpaidOrders([...])`, `onBusiness('stall')`, `manilaClock`.
- Tags: `@smoke` adds pay-later save, mark paid, pay all, edit unpaid, business switch.

---

## 4. Tasks (`specs/v4/tasks.md`, in order)

| # | Task | Covers |
|---|---|---|
| T0 | Create the spec files (§0) and the `npm run trace` script. **Gate 1: owner review.** | — |
| T1 | Schema v4 + migrations + backup v1–v3 import + seed loader from `seed-menu-v4.json` (idempotent) | F6-01..04, F2-03, F2-04, F7-05 |
| T2 | Domain: catalog, pricing, display name, menu per business | F2-01, 02, 05, 07, 11 |
| T3 | Business switcher, last-used business, cart guard, colours | F1-01..06 |
| T4 | Order screen updates: All tab, icons, from-price, search | F2-05, 06, 10 |
| T5 | Product editor with per-business availability/price | F2-08, 09, F1-07 |
| T6 | Domain: payment status, markPaid, payGroup, edit rules, unpaid grouping | F4-04, 05, 07, 08, 12 |
| T7 | Review screen, Paid sheet, Pay later + customer prompt, confirmation, slip status | F3-01..09 |
| T8 | Unpaid tab: list, filters, mark paid, pay all, edit mode, void, change customer | F4-01..10, (F4-11) |
| T9 | **Gate 2: owner real-phone check** of T7–T8 | — |
| T10 | Domain + UI: Sold/Collected/Unpaid reports, combined tax, per-business close | F5-01..06 |
| T11 | CSV changes + Unpaid CSV | F5-07..09 |
| T12 | Sync: new tables/fields through the adapter, FakeAdapter two-context tests | F6-05..07 |
| T13 | Simplification: remove templates/onboarding, hide multi-device UI, first-launch tips | F7-01..06 |
| T14 | Regression: full suite green (both projects), `npm run trace` green, deploy, update DECISIONS | all |

---

## 5. Worked examples (use as unit tests)
1. **Menu pricing:** Grumpy's Strawberry Milk Latte 700mL → 7900 + 3600 = **11500**. Grumpy's Spanish Latte 700mL → 6900 + 1000 = **7900**. Food Stall Lemon Flavored → 8000 + 2000 = **10000**.
2. **Disambiguation:** Grumpy's "Dark Choco" (Milk Tea) 500mL → display "Dark Choco (Milk Tea) – 500mL". Food Stall has no duplicates, so names appear as-is.
3. **Senior discount on an unpaid order edit:** unpaid order with Beef Tapa 10900 (senior) → discount 2180. Add Okinawa 500mL 6900 (none) → gross 17800, discount 2180, net **15620**.
4. **Sold/Collected:** see the F5-01 scenario → Sold 42000, Collected 38000, Unpaid 12000.
5. **Pay all across businesses (F4-12):** "Ate Joy" owes Grumpy's 13800 (2 orders) and Food Stall 13000 (1 order) → two payment groups: Grumpy's 13800 and Food Stall 13000. Collected today: Grumpy's +13800, Food Stall +13000.
6. **Close:** Grumpy's starting 50000 + collected 38000 = expected 88000. Counted 87000 → variance −1000 ("Short ₱10.00").
7. **Migration:** a v3 order of 13000 created 2026-11-30 → businessId `stall`, paid, paidAt 2026-11-30, counts in Sold and Collected on 2026-11-30 at Food Stall.

---

## 6. Out of scope
- More than two businesses, or business create/delete.
- Partial payments (payments are all or nothing).
- Customer database, contact details, or reminders to customers.
- Payment methods (GCash/Maya). Everything is treated as cash.
- Kitchen/preparation status, tables, queue numbers.
- Printing (E2/E3 remain deferred).

## 7. Definition of done
- Every MUST has at least one test whose title references its ID, and `npm run trace` passes.
- Unit and E2E suites are green on Android and iPhone projects in GitLab CI, `@smoke` on merge requests, full on main.
- Upgrading a real v3 phone keeps all past sales (as Food Stall, paid) and shows both menus.
- `docs/DECISIONS.md` is updated, and specs have changelog lines for anything that changed during implementation.

## 8. Open questions (owner to confirm at Gate 1; defaults are used if unanswered)
1. **Non Coffee 700mL** is +₱36 in the source menu (₱79 → ₱115). Correct? *Default: as given.*
2. **Matcha (Milk Tea)** is ₱74, with a note "+₱5 add-on". Is ₱74 the base price, or should it be ₱69 plus a ₱5 add-on option? *Default: ₱74 base, no add-on.*
3. **Lemon (Food Stall) flavors:** real flavor names instead of "Flavored"? *Default: Plain / Flavored (+₱20).*
4. **Day close per business:** are the two businesses separate cash boxes? *Default: yes, close per business.*
5. **Breakfast add-ons:** any extras like extra rice or egg at Grumpy's? *Default: none; can be added later as an option group.*
6. **Lemonade** is fixed at 700mL (₱70), and **Ice Scramble** has 500mL/700mL (+₱10). Correct? *Default: as given.*

---
*Changelog:* v4.0 — initial spec (2026-12-04).
