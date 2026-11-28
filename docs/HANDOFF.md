# TalaKita — Build Handoff for Claude Code

> **TalaKita: Sales Tracker for small food sellers. _I-tala ang kita._**

You are building the MVP of TalaKita, an offline-first, mobile-first PWA that records sales for a small Philippine food & beverage seller, computes Senior Citizen / PWD discounts, and estimates quarterly business tax. This document is the full spec from the planning session. Where something is marked **[Claude Code: choose]**, pick a sensible default, note the choice in `docs/DECISIONS.md`, and move on.

**How to work**
1. Save this file as `docs/HANDOFF.md` and create a short `CLAUDE.md` with the conventions in §10.
2. Build in the order in §12. Write the domain module (§5) and its unit tests **first**, before any UI.
3. Pause and summarize for the owner at the end of each milestone.

---

## 1. Product context

- **Primary user:** one small, **non-VAT-registered** F&B seller (gross sales well under ₱3M/year), fewer than 20 menu items, currently recording sales in a **paper notebook**.
- **Device:** mobile phone (Android likely; iPhone possible). Up to **2 staff on separate phones** in one store.
- **Language:** English only.
- **Core promise:** recording a sale is faster than writing it in the notebook — **≤ 3 taps** for a typical order.

### Positioning (important — legal)
- Category label is **"Sales Tracker"**. Tagline: _"your digital listahan."_
- The app is **not** a BIR-accredited POS and does **not** issue official receipts or invoices.
- **Never** use the words "POS", "cash register", "receipt", "resibo", or "invoice" in the UI.
- The printable/shareable summary is called an **"Order slip"**, and every slip shows the footer: **"This is not an official receipt/invoice."**
- Architecture should stay accreditation-friendly for the future (append-only orders, audit trail of voids), but accreditation is out of scope.

---

## 2. Scope

### MVP (Phase 1)
- First-run setup (business name, staff/device name, tax regime, add products, install prompt).
- Product grid order screen + custom item.
- Checkout with Senior/PWD discount on **marked items only**.
- Order slip (on-screen).
- Order history with void (reason required).
- Reports: daily summary, quarterly tax estimate, Senior/PWD log (shown only when relevant).
- Products management + menu export/import between phones.
- Data export: CSV + full JSON backup/restore + merge import from another phone.
- Backup reminders, persistent storage request, offline support, update prompt.

### Phase 2 (design for it, don't build it)
- Bluetooth thermal printing (58mm, ESC/POS via Web Bluetooth, Android Chrome only) with an async print queue.
- Share order slip as an image (iPhone fallback for printing).
- End-of-day cash count / closing.

### Phase 3 (later)
- Cloud sync (Supabase/Firebase/PocketBase), paid tier, possible BIR accreditation.
- Expense tracking.

### Non-goals for MVP
- Payment types (cash/GCash/Maya) — not tracked at all in MVP.
- VAT computation (seller is non-VAT; keep the engine extensible).
- Accounts, login, backend, sync, inventory, expenses, multi-language.

---

## 3. Tech stack

| Concern | Choice |
|---|---|
| Framework | **React + Vite + TypeScript** (strict mode) |
| Local DB | **Dexie** (IndexedDB) + `dexie-react-hooks` (`useLiveQuery`) |
| PWA | **vite-plugin-pwa** (Workbox), `registerType: 'prompt'` |
| Unit tests | **Vitest** |
| E2E tests | **Playwright** (mobile emulation, offline mode) |
| CI/CD | **GitLab CI** |
| Hosting | **GitLab Pages** |
| Styling | **[Claude Code: choose]** (e.g. Tailwind or CSS Modules) — keep bundle small |
| Routing | **[Claude Code: choose]** — HashRouter is simplest for GitLab Pages; otherwise configure a 404 fallback |
| State | Dexie live queries + React state. No Redux. |
| IDs | `crypto.randomUUID()` everywhere |

GitLab Pages serves from a subpath unless a custom domain is used: set Vite `base` from an env var (e.g. derived from `CI_PAGES_URL`) and make sure the PWA manifest `start_url`/`scope` match.

---

## 4. Data model (Dexie)

All money is stored as **integer centavos** (`number`, integer). Never store pesos as floats.
All timestamps are ISO-8601 UTC strings. Grouping by day/quarter uses **Asia/Manila** (§5.5).

```ts
// schemaVersion starts at 1. Use Dexie version() migrations for every change.

interface Product {
  id: string;            // UUID
  name: string;
  priceCentavos: number;
  category: string;      // e.g. "Meals", "Drinks", "Add-ons"
  sortOrder: number;
  active: boolean;       // soft-hide instead of delete
  createdAt: string;
  updatedAt: string;
}

interface Order {
  id: string;            // UUID
  deviceId: string;      // set once per install
  staffName: string;     // e.g. "Ana's phone"
  createdAt: string;
  updatedAt: string;
  grossCentavos: number;     // sum of line totals before discount
  discountCentavos: number;  // sum of line discounts
  netCentavos: number;       // gross - discount (amount due)
  cashReceivedCentavos?: number; // optional, for change computation only
  beneficiaries: Beneficiary[];  // senior/PWD info, may be empty
  voided: boolean;
  voidReason?: string;
  voidedAt?: string;
  printStatus: 'none' | 'queued' | 'printed'; // Phase 2 uses this; MVP always 'none'
  schemaVersion: number;
}

interface Beneficiary {
  type: 'senior' | 'pwd';
  name?: string;        // optional
  idNumber?: string;    // optional — personal data, stays on device
}

interface OrderItem {
  id: string;            // UUID
  orderId: string;
  productId?: string;    // undefined for custom items
  productName: string;   // SNAPSHOT at time of sale
  unitPriceCentavos: number; // SNAPSHOT at time of sale
  qty: number;           // integer >= 1
  lineTotalCentavos: number; // unitPrice * qty
  discountType: 'none' | 'senior' | 'pwd';
  discountCentavos: number;  // see §5.2
  createdAt: string;
  updatedAt: string;
}

interface Settings {   // single row, key 'settings'
  businessName: string;
  staffName: string;
  deviceId: string;
  taxRegime: 'percentage3' | 'eight' | 'unset';
  taxBase: 'gross' | 'net';   // default 'gross' — see §5.4
  menuOwner: boolean;         // this phone owns the product list
  onboardingDone: boolean;
}

interface Meta {       // key-value: lastBackupAt, lastImportAt, etc.
  key: string;
  value: string;
}
```

### Data rules
- **Orders are append-only.** After save, the only allowed changes are: void (`voided`, `voidReason`, `voidedAt`) and `printStatus`. Each change bumps `updatedAt`.
- **Never hard-delete** orders or items. Voided orders stay visible in history and reports (shown separately, excluded from totals).
- Products are soft-hidden (`active: false`), never deleted, so old orders keep their snapshots anyway.

---

## 5. Domain rules (pure TypeScript module, fully unit tested)

Put all of this in `src/domain/` with **no React or Dexie imports**. Everything takes plain objects and returns plain objects.

### 5.1 Money
- Helpers: `pesosToCentavos`, `centavosToDisplay` (`₱1,234.50`), safe add/multiply.
- Input fields accept pesos with up to 2 decimals; convert to centavos immediately.

### 5.2 Senior Citizen / PWD discount (non-VAT seller)
- Seller is non-VAT, so there is **no VAT exemption step**. The discount is a straight **20% off the marked items**.
- Discount applies **only to line items the user marks** as senior/PWD (the senior's/PWD's own consumption), not the whole order.
- **Rounding: per line item**, round half up to the nearest centavo:
  `lineDiscount = Math.round(lineTotalCentavos * 0.20)` (implement half-up explicitly; don't rely on banker's rounding).
- Order discount = sum of line discounts. Net = gross − discount.
- Keep the discount rate as a named constant (`SENIOR_PWD_RATE = 0.20`).
- Design the engine so a future VAT-registered mode can be added (price ÷ 1.12, then 20%) without rewriting callers — e.g. a `computeOrder(items, settings)` entry point. **Do not implement VAT mode now.**

**Worked examples (use as tests)**
| Case | Items | Gross | Discount | Net |
|---|---|---|---|---|
| A | Pancit ₱120 ×1 (senior), Iced tea ₱35 ×2 (none) | 19000 | 2400 | 16600 |
| B | Lomi ₱10.03 ×1 (pwd) | 1003 | 201 (200.6 → 201) | 802 |
| C | No marked items | any | 0 | = gross |
| D | Two seniors, each marks own meal ₱95 ×1 and ₱85 ×1 | 18000 | 3600 | 14400 |

### 5.3 Change
- `change = cashReceived - net` when cash received is entered; show an error state if cash < net.

### 5.4 Quarterly tax estimate (label everything as an **estimate**)
- Setting `taxRegime`:
  - `percentage3`: **3% of the quarter's sales** (BIR Form 2551Q, filed within 25 days after quarter end).
  - `eight`: **8% of year-to-date sales in excess of ₱250,000** (in lieu of graduated income tax and percentage tax). Show the cumulative YTD estimate and the amount attributable to the current quarter.
  - `unset`: hide the estimate, show a prompt to set it in Settings.
- Sales base: setting `taxBase` = `'gross'` (before discounts, **default**, conservative) or `'net'` (after discounts). Show which base is used. The owner will confirm the correct base with a bookkeeper.
- Exclude voided orders.
- Rates and the ₱250,000 threshold are named constants in one file.
- Always show: _"Estimate only. Confirm with your bookkeeper or the BIR."_

**Worked examples (use as tests)**
- percentage3, quarter sales ₱150,000.00 → estimate ₱4,500.00
- eight, YTD sales ₱400,000.00 → ₱12,000.00
- eight, YTD sales ₱200,000.00 → ₱0.00

### 5.5 Time
- Store UTC. Compute "day" and "quarter" in **Asia/Manila** using `Intl.DateTimeFormat` with `timeZone: 'Asia/Manila'`.
- Quarters are calendar quarters (Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec).
- Test boundaries: an order at 2026-03-31T16:30:00Z is **April 1** Manila time (Q2).
- Show today's date on the order screen so a wrong phone clock is noticeable.

### 5.6 Merge / import
- Import accepts a TalaKita JSON backup (§7.2) from this or another phone.
- **Upsert by `id`; the record with the later `updatedAt` wins.** This lets a void made on phone B propagate to phone A on re-import.
- Importing the same file twice must produce **no duplicates and no changes**.
- Products import the same way (menu sharing from the menu-owner phone).
- Validate `schemaVersion`; migrate older backups forward; reject newer-than-app backups with a clear message ("Update TalaKita first").
- Show an import summary: X new orders, Y updated, Z skipped.

---

## 6. Screens & UX

Mobile-first, one-handed. Tap targets ≥ 48px, high contrast (outdoor stalls in sunlight), respect the system font size (rem units), no hover-only interactions.

### 6.1 First-run setup (target < 2 minutes)
1. Business name.
2. Staff/phone name (e.g. "Ana's phone") — generates `deviceId`.
3. Tax regime: 3% percentage tax / 8% option / Not sure yet.
4. "Is this the main phone that manages the menu?" → `menuOwner`. If not, offer "Import menu from main phone".
5. Add products (name, price, category) — allow skipping and using custom items.
6. **Install to home screen** step: Android uses `beforeinstallprompt`; iOS shows Share → "Add to Home Screen" instructions and explains it protects their data.
7. Call `navigator.storage.persist()`.

### 6.2 Order screen (home)
- Top: business name, today's date (Manila), category tabs (swipeable).
- Middle: grid of large product buttons. **Tap = add 1. Long-press = set quantity.**
- "+ Custom item" button: price (required), name (optional), qty, toggle "Save to products".
- Bottom sticky bar: item count + total. Tap → Checkout.
- Typical sale = tap item(s) → tap total bar → tap Save. **≤ 3 taps.**

### 6.3 Checkout
- Line list with +/− quantity and remove.
- "Senior / PWD" button → mark lines (checkbox per line, choose senior or pwd) → optional beneficiary name and ID fields (never required, never block saving).
- Totals: Gross, Discount (if any), **Amount due**.
- Optional "Cash received" → shows change.
- **Save** → order slip view → "New order".

### 6.4 Order slip
- Business name, date/time, staff name, items, discount lines, total, cash/change if entered.
- Footer: **"This is not an official receipt/invoice."**
- MVP: on-screen only. Phase 2: share as image / print.

### 6.5 History
- Orders grouped by day (Manila), newest first, filter by staff/phone.
- Tap to view slip. **Void** requires a reason; voided orders show struck through with the reason.

### 6.6 Reports
- **Daily summary:** order count, gross, discounts, net, voided count/amount, breakdown per staff/phone. Should match what the seller would tally by hand.
- **Quarterly estimate:** per §5.4, with quarter picker.
- **Senior/PWD log:** **shown only if the selected period has ≥ 1 senior/PWD order.** Columns: date, type, name, ID number, discounted items, gross of discounted items, discount, net.

### 6.7 Products
- Add/edit/hide, reorder, categories.
- "Share menu" (export products JSON) and "Import menu".

### 6.8 Settings & data
- Business name, staff name, tax regime, tax base.
- **Backup:** full JSON backup via Web Share API (`navigator.share({ files })`) with download fallback.
- **Restore / Merge from another phone:** file picker → import (§5.6).
- **Export CSV** (§7.1) by date range or quarter.
- Last backup date. Privacy note (data stays on this phone; Senior/PWD IDs are personal data).
- App version + "Check for update".

### 6.9 System UX
- **Backup reminder:** banner when `lastBackupAt` is older than 7 days (or never), with a one-tap backup button.
- **Update prompt:** when a new service worker is waiting, show "New version available — tap to refresh". Never auto-reload mid-sale.
- Works fully offline after first load.

---

## 7. Export formats

### 7.1 CSV (opens directly in Excel / Google Sheets)
- UTF-8 **with BOM** (so Excel shows ₱ and ñ correctly), comma-separated, proper quoting.
- Amounts exported in **pesos with 2 decimals** (e.g. `120.00`), not centavos.
- Dates in Manila local time `YYYY-MM-DD HH:mm`.
- Files:
  - `talakita-sales-<range>.csv` — one row per line item, with order columns repeated: order_id, date, staff, product, unit_price, qty, line_total, discount_type, discount, voided, void_reason.
  - `talakita-orders-<range>.csv` — one row per order: order_id, date, staff, gross, discount, net, voided, void_reason.
  - `talakita-senior-pwd-log-<range>.csv` — **only when the user explicitly exports it**, never bundled by default.

### 7.2 JSON backup
```json
{
  "app": "TalaKita",
  "schemaVersion": 1,
  "exportedAt": "ISO",
  "deviceId": "...",
  "staffName": "...",
  "products": [], "orders": [], "orderItems": [],
  "settings": { }
}
```
- Contains everything, including beneficiaries.
- Filename: `talakita-backup-<staff>-<YYYYMMDD-HHmm>.json`.

---

## 8. Phase 2 hooks (design now, build later)
- `printStatus` field already exists. A future print queue sends `queued` slips when a printer connects; saving a sale must **never** wait on printing.
- Keep slip rendering in a component that can render to (a) screen, (b) ESC/POS text, (c) image.
- Web Bluetooth works in Android Chrome only; iPhone gets "share slip as image".

---

## 9. Testing

The owner is a QA automation engineer — test quality matters.

### 9.1 Unit (Vitest) — `src/domain/**`
- Money conversion and formatting.
- Discount cases A–D (§5.2) plus half-up rounding edge cases.
- Change computation, including cash < net.
- Tax estimates (§5.4) for both regimes, both bases, voided exclusion.
- Manila day/quarter boundaries (§5.5).
- Merge: new records, newer-wins updates, void propagation, idempotent re-import, schema version rejection.
- CSV: BOM, quoting of commas/quotes/newlines in product names, peso formatting.

### 9.2 E2E (Playwright)
- Projects: Android phone emulation (e.g. Pixel 5) and iPhone emulation (WebKit).
- Flows:
  - Onboarding → add products → record a 3-tap sale → appears in history and daily summary.
  - Custom item with "Save to products".
  - Senior/PWD on marked items only; slip shows correct totals.
  - Void with reason → excluded from totals, visible in history.
  - **Offline:** `context.setOffline(true)` after first load; record sales; reload; data persists.
  - Backup → restore on a fresh context → identical data.
  - **Two-phone merge:** two browser contexts as phone A and B, B exports, A imports; totals combine; import twice → no duplicates; void on B → re-import → excluded on A.
  - Senior/PWD log hidden when no discounted orders, visible when there are.
  - Slip footer text present; UI never contains "POS", "receipt", "invoice".
- Optional: CPU throttling via CDP on Chromium to simulate a low-end phone.

### 9.3 Coverage target
- Domain module: ≥ 90% lines/branches.

---

## 10. Conventions (put in CLAUDE.md)
- TypeScript strict; no `any` in `src/domain`.
- Money = integer centavos; conversions only at UI/export edges.
- All business rules live in `src/domain` as pure functions with tests.
- Dexie access only through a `src/data/` repository layer.
- Copy rules from §1 Positioning (banned words, slip footer).
- Every schema change = new Dexie version + migration + backup-import migration + test.
- Record any **[Claude Code: choose]** decision in `docs/DECISIONS.md`.

---

## 11. CI/CD (GitLab)
- `.gitlab-ci.yml` stages: `install` → `lint` (ESLint + `tsc --noEmit`) → `unit` (Vitest + coverage) → `e2e` (Playwright, use the official `mcr.microsoft.com/playwright` image matching the installed version) → `build` → `pages`.
- `pages` job runs **only on the default branch** and only if all tests pass; publishes `dist/` as `public/`.
- Cache `node_modules` / npm cache; store Playwright HTML report and traces as artifacts on failure.
- Merge requests run everything except `pages`.

---

## 12. Build order (milestones)
1. **Scaffold:** Vite + React + TS, ESLint, Vitest, Playwright, GitLab CI skeleton, vite-plugin-pwa, Pages deploy of a hello screen.
2. **Domain module + unit tests** (§5) — all worked examples passing.
3. **Data layer:** Dexie schema v1, repositories, settings, deviceId.
4. **Onboarding + Products.**
5. **Order screen + Checkout + Slip** (including Senior/PWD).
6. **History + Void.**
7. **Reports** (daily, quarterly estimate, conditional Senior/PWD log).
8. **Export / Backup / Restore / Merge** + backup reminder.
9. **PWA polish:** install flow, persistent storage, update prompt, offline E2E.
10. **Full E2E suite green in CI**, deployed to GitLab Pages.

---

## 13. Open items for the owner (don't block on these)
- Confirm with a bookkeeper: which tax regime the seller registered under, and whether the tax base should be gross or net of Senior/PWD discounts (default: gross).
- Confirm the exact Senior/PWD record-keeping fields required (current fields: date, name, ID number, items, amounts).
- Domain and trademark check for "TalaKita" (talakita.com / .app / .ph, IPOPHL). Avoid visual confusion with the "Tala" lending app — keep "Kita" prominent in the logo.
- Which phones the seller and staff use (affects Phase 2 printing).
