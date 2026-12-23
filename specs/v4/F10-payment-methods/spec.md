# F10 — Payment methods (Cash, GCash, Maya)

Every payment used to count as cash (D40), so a GCash sale made Close day look short. The seller now says how each sale was paid.

**Status: requested by the owner 2026-12-23.** Replaces SPEC_v4 §6 "Payment methods … out of scope".

## Requirements
- **F10-01 MUST** The payment sheet (Paid, Mark paid, Pay all) has **Cash · GCash · Maya**. Cash is chosen by default, so a cash sale takes no extra tap (constitution rule 2).
- **F10-02 MUST** With GCash or Maya, the cash field, quick amounts and change are hidden, and the order is saved with no cash and no change. Cash with GCash or Maya is refused by the domain.
- **F10-03 MUST** Stored as `Order.paymentMethod?: 'cash' | 'gcash' | 'maya'`, and on the `PaymentGroup` for Pay all. Missing means cash: every sale before F10, and cash sales. An unpaid order has none. Optional and unindexed: no Dexie version (D80). Backup import checks it, and older backups import unchanged.
- **F10-04 MUST** Once paid, the method is locked like the rest of the payment. To fix a wrong one, void and enter again.
- **F10-05 MUST** Close day's expected cash counts **cash payments only**. GCash and Maya for the day are listed under it as "not in the cash box".
- **F10-06 MUST** A GCash or Maya sale never makes a close stale, never counts as a "late sale" since a close, and doesn't show the closed-day warning (F9-08).
- **F10-07 MUST** Reports split Collected by method when anything in the period was paid by GCash or Maya.
- **F10-08 MUST** The save confirmation, the order slip (screen and print) and History name GCash or Maya. Cash sales look as before.
- **F10-09 MUST** The orders CSV adds `payment_method` as its last-but-one column (empty while unpaid).

## Worked examples (unit tests)
- Close day: starting ₱500, cash sale ₱109, GCash sale ₱79 → expected cash ₱609; GCash ₱79 listed apart.

## Out of scope
- Splitting one payment over two methods; reference numbers; fees; changing the method of a paid order.

---
*Changelog:*
- v4.0 (2026-12-23): first version (owner request).
