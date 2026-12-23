# F13 — Finding orders and products

**Status: requested by the owner 2026-12-23.**

## Requirements
- **F13-01 MUST** History has a search box. It finds an order by customer, item, note, order number (`#A1B2C3`) or amount ("109", "109.00"), ignoring case and accents.
- **F13-02 MUST** History can be filtered by business and by **Unpaid**, **Voided** or **GCash/Maya**. Filters and search combine.
- **F13-03 MUST** While searching or filtering, History looks back at least 90 days, and "Show 7 more days" goes further.
- **F13-04 MUST** Products has a search box (as F2-10) and an All / per-business filter. Categories with no match are hidden.

---
*Changelog:*
- v4.0 (2026-12-23): first version (owner request).
