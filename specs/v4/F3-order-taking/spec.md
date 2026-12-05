# F3 — Order taking

## Requirements
- **F3-01 MUST** Core flow: tap products on the grid → bottom cart bar (count and total) → tap to open **Review**.
- **F3-02 MUST** Review shows: business label, lines (with E6 stepper/qty controls), Senior/PWD control (unchanged rules), totals, an optional **Customer** field, and two primary buttons: **Pay later** and **Paid**.
- **F3-03 MUST** **Customer field:** free text (e.g. "Ate Joy", "Table 2"), with suggestions from labels used in the last 30 days (any business), most recent first, matched case-insensitively.
- **F3-04 MUST** **Paid:** opens a payment sheet with cash-received input, quick chips (**Exact**, ₱100, ₱200, ₱500, ₱1000), live change, and **Done**. Cash is optional: Done with no amount entered records the order as paid with no cash amount. Cash below the total is blocked with a clear message.
- **F3-05 MUST** On Paid, the order is saved with `paymentStatus: 'paid'`, `paidAt = now`, `createdAt = now`, the cash and change if entered, and is locked (F4-08).
- **F3-06 MUST** **Pay later:** requires a customer label. If the field is empty, a small prompt "Who will pay later?" appears with the field focused and suggestions. The order saves as `paymentStatus: 'unpaid'`, with no cash entry.
- **F3-07 MUST** After saving (either way): a short confirmation ("Saved · Unpaid · Ate Joy · ₱238.00", or "Saved · Paid · Change ₱62.00"), the cart clears, and the app returns to the grid on the same business. Viewing the slip is a link in the confirmation, not a forced step.
- **F3-08 MUST** Tap counts: a one-item paid order without cash entry takes ≤ 4 taps (item → cart bar → Paid → Done). A pay-later order with a suggested customer takes ≤ 5.
- **F3-09 MUST** The slip shows the business full name, customer label (if any), and a clear **PAID** or **UNPAID** status, plus the existing footer lines.

## Acceptance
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

## Notes (Claude Code)
- **Review replaces today's Checkout screen.** Its Senior/PWD details (name/ID) stay as they are, and stay phone-only (E9).
- **Tap counts (F3-08)** apply to a product with no options or with defaults for every required group. A product whose required group has no default (e.g. Chicken Poppers' Flavor) adds the option tap. The E2E test counts taps through the page objects.
- **Pay-later count:** item → cart bar → Pay later → suggestion → confirm = 5.
- **Customer suggestions** come from this phone's orders, including synced ones. Labels are trimmed; matching ignores case; the most recent spelling is the one shown.
- **The confirmation (F3-07)** stays on the order screen until the next item is tapped or it is closed, so "View slip" never vanishes before the seller reaches it.
- **The Unpaid badge** in the F3-06 scenario arrives with the Unpaid tab (T8). T7 checks the saved unpaid order through the confirmation and the slip.
- **Payment sheet (F3-04):** chips below the amount due are disabled; Exact fills the amount due. The sheet opens on the chips, not the cash field, so the phone keyboard doesn't cover Done.
- **The slip (F3-09)** is headed by the business's full name (Settings → Businesses), no longer the business name from setup.

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 §2 F3.
- v4.1 (2026-12-05): notes on the confirmation, the Unpaid badge (T8), the payment sheet and the slip heading, T7.
