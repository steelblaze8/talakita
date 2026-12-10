# F9 — Late entries (sales for an earlier day)

Lets the seller record a sale on the day it really happened, when it was forgotten or written on paper and entered later. Today every order is stamped "now" (`createdAt = now`), so a sale from yesterday counts toward today's Sold, Collected, day close and maybe the wrong quarter.

**Status: built (T9.1–T9.4, 2026-12-10); decisions in DECISIONS D81.**

## Definitions (domain)
- **Sale time:** the moment the sale happened. Stored in `createdAt`, as today. Reports, History, slips and CSV already group by it, so a late entry lands on the right day with no change to their rules.
- **Entered at:** when the order was really saved on the phone. New optional field `Order.enteredAt`, set **only** on late entries. When it's missing, the order was entered at its `createdAt`.
- **Late entry:** any order with `enteredAt` set.

## Requirements

### Recording
- **F9-01 MUST** Review has a **Sale time** row showing "Now" by default. Tapping it opens a sheet with **Now**, **Yesterday**, and **Pick a day** (today and the 14 Manila days before it), plus a **time** field (12:00 PM when a past day is picked, the current time for today). A normal sale needs no extra tap (constitution rule 2).
- **F9-02 MUST** The chosen sale time can't be in the future and can't be more than **14 Manila days** before today (`LATE_ENTRY_MAX_DAYS = 14`). Today with an earlier time is allowed ("I forgot the 8 AM order"). The check is a pure domain function `checkSaleTime(saleTime, now)`, in Asia/Manila.
- **F9-03 MUST** When a sale time other than Now is chosen, the order is saved with `createdAt = sale time` and `enteredAt = now`. Items get the same `createdAt`. `updatedAt = now`.
- **F9-04 MUST** A **paid** late entry has `paidAt = createdAt` (as F3-05), so it counts in that day's **Collected** and that day's close. A **pay-later** late entry is unpaid with no `paidAt`. When it's paid later, `paidAt` is the payment time (F4-04).
- **F9-05 MUST** While a sale time other than Now is chosen, a banner shows on the Order and Review screens: "Recording for Wed, Dec 9 · 6:30 PM · Back to now". It uses the warning colour, not a business colour. The sale time goes back to **Now after every save** (owner), so the next order is never backdated by accident. It also goes back to Now on **Back to now**, when the cart is cleared, and when the app is reopened.

### Rules that don't change
- **F9-06 MUST** `createdAt` and `enteredAt` never change after saving, paid or unpaid (`isAllowedOrderChange` refuses both). To fix a wrong sale time, the seller voids the order ("Mistake") and enters it again.
- **F9-07 MUST** Late entries follow every other rule unchanged: business, Senior/PWD, options, pay later, edit while unpaid, void, printing, sync and merge (newer `updatedAt` wins).

### Closed days
- **F9-08 MUST** If this phone already closed that **business and day**, Review warns before saving: "Dec 9 is already closed for Grumpy's. This sale will change its expected cash." Choices: **Save anyway** · **Cancel**. The old close is never changed (it's a snapshot).
- **F9-09 MUST** After a late entry is saved into a closed day, the confirmation offers **Close Dec 9 again**. It opens Close day for that business and date and saves a new close that supersedes the old one (existing re-close, shown as "Re-closed"). Reports for that day show "Closed before 1 late sale" until it's closed again. This uses a pure domain function `lateSinceClose(close, orders)`: the paid, non-voided orders of that phone, business and day with `enteredAt` after the close's `createdAt`.

### Showing late entries
- **F9-10 MUST** History and the order slip view show a **Late entry** tag on late entries, with "Entered Dec 10, 9:14 AM" on the slip view. The printed slip shows the sale time as usual, with no late-entry line.
- **F9-11 MUST** Reports for a day with late entries show "Includes N late entries" under the summary.
- **F9-12 MUST** The orders CSV adds `entered_at` (empty when not a late entry) after `paid_at`.
- **F9-13 MUST** If the sale time falls in an **earlier quarter** than today, the sheet notes "This sale counts in Q4 2026" before saving, because it changes that quarter's tax estimate.

### Data
- **F9-14 MUST** `Order.enteredAt?: string` (ISO UTC). It's optional and not indexed, with **no new Dexie version** (same reasoning as D80: no existing data changes, and bumping a synced table is advised against, D47). Backup import accepts and checks it (a valid ISO time, not before `createdAt`), and an older backup without it imports unchanged. Sync carries it like any other order field.

## Acceptance
```gherkin
Scenario: [F9-03][F9-04] a forgotten paid sale counts on the day it happened
  Given today is Dec 10 at Grumpy's
  When I add "Beef Tapa" and choose sale time "Yesterday" at 6:30 PM
  And I pay with exact cash
  Then the order's createdAt and paidAt are Dec 9, 6:30 PM Manila
  And Dec 9's Sold and Collected for Grumpy's include ₱109.00
  And today's Sold and Collected don't include it
  And History shows it on Dec 9 with a "Late entry" tag

Scenario: [F9-02] sale time can't be in the future or older than 14 days
  When I pick today at a time later than now
  Then Save is disabled with "Sale time can't be in the future"
  And days before Nov 26 can't be picked

Scenario: [F9-05] the sale time goes back to now after saving
  Given I chose sale time "Yesterday" at 6:30 PM
  Then the Order and Review screens show "Recording for Wed, Dec 9 · 6:30 PM"
  When I save the order
  Then the banner is gone and Review shows sale time "Now"
  And the next order is saved with sale time now and no enteredAt

Scenario: [F9-08][F9-09] entering into a closed day
  Given I closed Dec 9 for Grumpy's on this phone
  When I save a paid late entry for Dec 9 at Grumpy's
  Then I'm warned "Dec 9 is already closed for Grumpy's"
  When I tap "Save anyway"
  Then the confirmation offers "Close Dec 9 again"
  And Reports for Dec 9 show "Closed before 1 late sale"
```

## Worked examples (unit tests)
- **checkSaleTime (F9-02):** now = 2026-12-10T01:14:00Z (9:14 AM Manila). OK: 2026-12-09T10:30:00Z (Dec 9, 6:30 PM), 2026-12-10T00:00:00Z (8 AM today), 2026-11-25T16:00:00Z (Nov 26, 12:00 AM Manila, the 14th day back). Refused: 2026-12-10T02:00:00Z (future), 2026-11-25T15:59:00Z (Nov 25, 11:59 PM Manila).
- **Late paid entry (F9-04):** Beef Tapa 10900 at Dec 9 6:30 PM, entered Dec 10 9:14 AM → Dec 9 Sold +10900, Collected +10900; Dec 10 unchanged.
- **Late pay-later entry (F9-04):** Okinawa 6900 for "Kuya Ben" at Dec 9, paid Dec 10 → Dec 9 Sold +6900; Dec 10 Collected +6900.
- **lateSinceClose (F9-09):** close for Dec 9 created Dec 9 9:00 PM with expected 38000; a paid late entry of 10900 entered Dec 10 → 1 late sale, 10900; a new close expects 48900 + starting cash.
- **Quarter note (F9-13):** today 2027-01-02, sale time 2026-12-31 → "This sale counts in Q4 2026".

## Notes (Claude Code)
- **Why `createdAt` holds the sale time:** Sold, Collected, History, the Senior/PWD log, CSV dates, the slip date and the tax estimate all read `createdAt` (and `paidAt`). Keeping the sale time there makes every report right without touching their rules. The real entry time lives in `enteredAt` so nothing is hidden.
- **Whose close (F9-08):** a close counts the orders this phone recorded (F5 notes, D36), so the warning only checks this phone's closes. A late entry on another phone of the store reaches the day by sync. The E9 coverage line can't tell, because that phone may have synced after the day ended (known limit, noted in DECISIONS when built).
- **Order within a minute:** several late entries at the same sale time are listed by `enteredAt`.
- **Constitution:** no rule changes. Rule 4 (records are trustworthy) is why `enteredAt` is kept and shown, and why the sale time is locked after saving.
- **CLAUDE.md** says every schema change gets a Dexie version. F9-14 follows D80's exception for an optional, unindexed field on a synced table. CLAUDE.md gets a line about that exception when F9 lands.

## Open questions (answered by the owner, 2026-12-10)
1. **How far back?** *Proposed: 7 days.* **Answer: 14 days** (F9-01, F9-02).
2. **Keep the late day for the next orders (F9-05)?** *Proposed: yes, until Back to now.* **Answer: no; the sale time goes back to Now after every save.**
3. **Closed day (F9-08):** *Proposed: warn and allow, then offer to close again.* **Answer: warn and allow.**
4. **Time field default:** *Proposed: 12:00 PM when a past day is picked, the current time for today.* **Answer: as proposed.**
5. **Staff phones:** *Proposed: every phone can enter late sales.* **Answer: every phone.**

## Out of scope
- Changing the sale time of an existing order (void and enter again).
- Entering sales for the future, or more than the limit back.
- Importing a whole day of sales from a file.

---
*Changelog:*
- v4.0 (2026-12-10): first draft (owner asked whether sales could be entered for the previous day).
- v4.1 (2026-12-10): owner answers: 14 days back, sale time back to Now after every save, warn and allow on a closed day, proposed time default, every phone.
- v4.2 (2026-12-10): built. The closed-day warning (F9-08) is for paid late entries only: a pay-later one brings no cash, so it doesn't change the close (D81).
