# F4 — Unpaid orders

## Requirements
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

## Acceptance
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

## Worked examples (unit tests)
- **Senior discount on an unpaid edit:** Beef Tapa 10900 (senior) → discount 2180. Add Okinawa 500mL 6900 (none) → gross 17800, discount 2180, net **15620**.
- **Pay all across businesses (F4-12):** "Ate Joy" owes Grumpy's 13800 (2 orders) and Food Stall 13000 (1 order) → two payment groups: Grumpy's 13800 and Food Stall 13000. Collected today: Grumpy's +13800, Food Stall +13000.

## Notes (Claude Code)
- **Sync safety of edits (F4-07):** an edit writes the changed order fields and item rows with `update()` (field-level, E9 D47/D51), never whole-object puts. Two phones editing the same unpaid order is resolved per field, newer wins.
- **Cash on a group payment (F4-05):** cash and change live on the `PaymentGroup`, not on the orders. Each order slip shows the group line and the group's cash and change.
- **Age labels (F4-02):** Manila time. Same Manila day: under 1 hour "N min" (at least "1 min"), else "1 hr" / "N hrs". The previous Manila day: "yesterday" (even if under 24 hours ago). Older: "N days", counted in Manila dates.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F4 and §5 examples 3 and 5.
- v4.1 (2026-12-05): age labels count Manila days (an order from 11:30 PM is "yesterday" at 10 AM), T6.
