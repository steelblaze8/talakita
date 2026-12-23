# F12 — Reports: best sellers, more periods, a clearer picture

**Status: requested by the owner 2026-12-23.**

## Requirements
- **F12-01 MUST** **Best sellers** lists each product sold in the period with quantity and net sales, most sold first. Voided orders and removed lines don't count. A renamed product is one row under its latest name. Options are combined (Sales by option splits them).
- **F12-02 MUST** Best sellers can be ranked by **Quantity** or **Sales**. It shows 5, with **Show all**.
- **F12-03 MUST** Under All with two businesses, each row names its business, and the same product at both is two rows.
- **F12-04 MUST** Reports periods are **Day, Week, Month, Quarter, Custom**. Weeks run Monday to Sunday. Everything is by Manila day. Custom takes From and To (no future days; From is never after To).
- **F12-05 MUST** The summary leads with one large **Sold** figure and compares it with the period before: last week for a day (same weekday) or week, last month, last quarter, or the same number of days before for Custom. A period still running compares only the days so far. **Today** shows last week's full-day figure with no percentage, because the day isn't over.
- **F12-06 MUST** A small bar chart shows Sold over the period: by hour for a day, by day up to 31 days, else by month. Each bar can be tapped to read its amount, and has a text label for screen readers. No chart when nothing sold.
- **F12-07 MUST** Tax estimate stays on Quarter only, and the business filter applies to every new card.

## Worked examples (unit tests)
- Week of Wed 2026-12-23: 2026-12-21 to 2026-12-27; compared with 2026-12-14 to 2026-12-16 (3 days so far).
- Month of 2026-03-31, on that day: compared with 2026-02-01 to 2026-02-28.

---
*Changelog:*
- v4.0 (2026-12-23): first version (owner request).
