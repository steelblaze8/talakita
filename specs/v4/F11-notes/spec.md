# F11 — Notes on items and orders

"No egg", "less ice", "deliver at 3".

**Status: requested by the owner 2026-12-23.**

## Requirements
- **F11-01 MUST** Each line on Review has **Add note** (or its note, to change it). An empty note removes it. At most 80 characters; spaces are tidied.
- **F11-02 MUST** Lines with different notes stay separate. Tapping the product again adds to the line with no note, never to a noted one. Senior/PWD splitting keeps the note on both parts.
- **F11-03 MUST** Review has an **Order note**, folded behind "Add order note" until used.
- **F11-04 MUST** Both show on the order slip, on screen and printed.
- **F11-05 MUST** On an unpaid order both can be changed in Edit order. On a paid order both are locked.
- **F11-06 MUST** Stored as `OrderItem.note?` and `Order.note?`: optional, unindexed, no Dexie version (D80). Backup import checks them.
- **F11-07 MUST** The sales CSV ends with `note` (the item's) and the orders CSV ends with `note` (the order's).

---
*Changelog:*
- v4.0 (2026-12-23): first version (owner request).
