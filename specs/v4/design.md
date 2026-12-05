# v4 — Design

## 3.1 Data model changes
Shipped as Dexie/backup schema **v5** (built on E9, overview Q7 confirmed), with one new Dexie version and its migrations.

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
// priceCentavos (old single price) removed after migration (done in T5). The cart and option rules
// work on PricedProduct = Product & { priceCentavos } (a product as one business sells it, from pricedMenu).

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

**Notes (Claude Code)**
- **Store settings:** `storeSettings.businessName` (E9 v4) is superseded by `businesses[].fullName`. The tax regime and base stay in `storeSettings` (one tax registration, F5-03).
- **Indexes:**
  - `orders`: `businessId`, `paymentStatus`, `paidAt` (Unpaid list, Collected);
  - `paymentGroups`: `businessId`, `paidAt`;
  - `products`: `templateKey` (seeding).
- **Seed:** loaded from `specs/v4/seed-menu-v4.json`, copied to `src/seed/seed-menu-v4.json` at T1 so the app bundles it. Prices in pesos are converted to centavos once, in the domain loader.
- **Option groups** get stable ids derived from the product key and the preset (e.g. `grumpys/okinawa#size10`), so re-seeding and two phones seeding offline produce the same ids.
- **Product ids for seeded items** are derived from the key too (not random), so two phones seeding before their first sync don't create duplicates.

## 3.2 Domain functions (pure, `src/domain`)
- `menuFor(products, businessId)` → available products, sorted by category order, then `sortOrder`.
- `unitPrice(product, businessId, selectedOptions)`.
- `displayName(product, selectedOptions, menu)`, including category disambiguation (F2-07).
- `computeOrder(lines, businessId, settings)`. Existing discount rules are unchanged.
- `canEdit(order)` → unpaid and not voided.
- `applyEdit(order, items, changes)` → new items with soft-removes and recalculated totals.
- `markPaid(order, { cash?, now })` and `payGroup(orders, { cash?, now })` (groups per business, F4-12).
- `groupUnpaid(orders, filter)` → customer groups (F4-02).
- `sold(orders, period, businessId?)`, `collected(orders, period, businessId?)`, `unpaidNow(orders, businessId?)`.
- `expectedCash(close, orders)` using collected (F5-04).
- `customerSuggestions(orders, now)`.
- Time helpers stay Asia/Manila.

## 3.3 UI structure
- **Bottom nav:** **Order** · **Unpaid (badge)** · **History** · **Reports** · **More** (Products, Settings, Backup, About).
- **Order screen:** business switcher → search (F2-10) → category tabs (All first) → grid → E6 stepper → cart bar.
- **Review screen** → payment sheet (Paid) or customer prompt (Pay later).
- **Edit mode:** the same order screen with a banner, and **Save changes** replacing the cart bar action.
- **Notes (Claude Code):**
  - The E9 sync status chip stays at the top of every screen while signed in.
  - Close day stays reachable from Reports and from its reminder.

## 3.4 Test organization (E7)
- **New page objects:** `BusinessSwitcher` (component), `ReviewPage`, `PaymentSheet` (component), `CustomerPrompt` (component), `UnpaidPage`, `EditOrderBanner` (component).
- **Fixtures:** `withUnpaidOrders([...])`, `onBusiness('stall')`, `manilaClock`.
- **Tags:** `@smoke` adds pay-later save, mark paid, pay all, edit unpaid, business switch.
- **Requirement IDs in titles:** `test('[F1-03] switching business swaps the menu and prices', { tag: '@smoke' }, …)`, and the same for Vitest `it('[F2-02] …')`. A test may cover several: `[F4-04][F5-01] …`.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §3, plus Claude Code's notes (schema number, indexes, deterministic seed ids, ID-prefixed titles).
- v4.1 (2026-12-04): `priceCentavos` kept as a temporary mirror until T5.
- v4.2 (2026-12-05): mirror removed in T5; `PricedProduct` for the cart; the migration drops the old field.
