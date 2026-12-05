# F5 — Reports and end-of-day close

## Definitions (domain)
- **Sold (period):** sum of `netCentavos` of non-voided orders **created** in the period, paid or unpaid.
- **Collected (period):** sum of `netCentavos` of non-voided orders **paid** (`paidAt`) in the period.
- **Unpaid (now):** sum of `netCentavos` of non-voided unpaid orders, regardless of date.

## Requirements
- **F5-01 MUST** The daily summary shows **Sold**, **Collected** and **Unpaid now**, each per business plus an **All** total, along with order counts, discounts and voids as before.
- **F5-02 MUST** Business selector on Reports: All | Grumpy's | Food Stall (defaults to All).
- **F5-03 MUST** The quarterly tax estimate is **combined across both businesses** (one tax registration) and uses **Sold**, i.e. sales recognized when the order was created, paid or not. The existing regime and base settings stay.
- **F5-04 MUST** **End-of-day close is per business** (separate cash boxes; see overview Q4). Expected cash = starting cash + **Collected** today for that business. Closing a business doesn't close the other.
- **F5-05 MUST** The close screen shows "N unpaid orders · ₱X still owed" for that business as information, not as a shortfall.
- **F5-06 MUST** Existing day-close records (pre-v4) are kept and shown with the business they're migrated to (F6-03).
- **F5-07 MUST** Senior/PWD log, sales-by-option report and CSV exports gain a `business` column and respect the business selector.
- **F5-08 MUST** The orders CSV adds `business, customer, payment_status, paid_at, payment_group_id`. The sales (line) CSV adds `business`.
- **F5-09 SHOULD** An **Unpaid CSV** export (customer, business, created_at, items, amount).

## Acceptance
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

## Worked examples (unit tests)
- **Sold/Collected:** the F5-01 scenario → Sold 42000, Collected 38000, Unpaid 12000.
- **Close:** Grumpy's starting 50000 + collected 38000 = expected 88000. Counted 87000 → variance −1000 ("Short ₱10.00").

## Notes (Claude Code)
- **Two phones on one business** (with sync): each phone still closes its own cash box (today's rule, D36), now per business. The "All phones" combined line is per business.
- **"Collected" for a group payment** counts each order's net once, on the group's `paidAt`.
- **The E9 coverage line** ("All phones synced") stays under each summary when signed in.
- **Whose cash a payment is (F5-04, v4.1):** a phone's close counts the orders it recorded that were paid that day. Orders don't record which phone took the payment, so with two phones a pay-later order paid on the other phone still counts on the phone that recorded it. That's fine on one phone today. Recording the paying phone belongs with T12 (sync).
- **The selector (F5-02)** filters every card except the tax estimate, which is for both businesses (F5-03). That includes Sales by option and the Senior/PWD log; their business column comes in T11 (F5-07). Businesses with no menu and no orders on the phone aren't offered, so a one-business phone shows no selector.
- **CSV files (F5-07..09, v4.2):** the `business` column holds the business's label ("Grumpy's") and comes right after `date` in every file, the day-closes CSV included. Settings → Export has a Business choice (All, or one business; the file name then carries it, e.g. `talakita-sales-grumpys-2026-Q4.csv`). The Unpaid CSV is who owes now, whatever the period: `talakita-unpaid-<today>.csv` with `order_id` first. Lines removed from an unpaid order are left out of every file and report.
- **Close day (F5-04):** a "Cash box" choice (Grumpy's | Food Stall) opens on the business in use. The 8 PM reminder is for the business in use.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F5 and §5 examples 4 and 6.
- v4.1 (2026-12-05): notes on whose cash a payment is, the selector and the cash box choice, T10.
- v4.2 (2026-12-05): note on the CSV files, T11.
