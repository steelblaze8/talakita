# E9 cloud sync — real-phone test (owner)

This is the checklist from HANDOFF_E9 §9.2 for two real phones. It takes about an hour, plus one day for step 7. Write what you see in the **Result** column (✅, ❌ + a short note, or a screenshot name). Anything surprising is worth a note, even if the step "passed".

## Before you start
- **Phones:** **A** = the owner phone, **B** = the staff phone. One Android and one iPhone is ideal.
- **Accounts:** A signs in as `jgg.projectbuilds+storeA@gmail.com`, B as `jgg.projectbuilds+phoneB@gmail.com`. Codes arrive in the `jgg.projectbuilds` inbox (check Spam). Codes are **8 letters and digits**.
- **Address:** open the **spike preview address** Claude gives you, never the normal TalaKita address. The preview is a separate app with its own data, so nothing you do here touches your real sales.
- **Install (optional):** on each phone, use the browser's "Add to Home Screen". Note whether you test in the browser or the installed app.
- **Setup:** on A, set up the business normally (any name) and add 3 menu items, one with options (e.g. Milktea with Size). On B, finish setup with the staff name "B" and add no menu.

## Join the store
| # | Do this | Expect | Result |
|---|---|---|---|
| J1 | A: Settings → Cloud sync → email → Send code → enter the code | "Signed in as …storea@gmail.com". A chip at the top says "Synced" | |
| J2 | A: Create store | "Sent to <store>: 3 menu items, 0 sales…". "You are an owner" | |
| J3 | A: Invite by email → B's address, Role Staff → Send invite | B listed as "Staff · Invited". Note whether an invitation email arrives | |
| J4 | B: Settings → Cloud sync → sign in with B's address | An invitation from A's store shows | |
| J5 | B: Join | "You are staff". Within a minute, B's Order screen shows A's 3 menu items | |

## The checklist (HANDOFF_E9 §9.2)
| # | Do this | Expect | Result |
|---|---|---|---|
| 1 | Both phones in **airplane mode**. On each: 5 sales, including one Senior/PWD sale with a name and ID, and void one sale (reason "test") | Every sale saves at once. Chip: "Offline · N sales waiting to sync" | |
| 2 | Airplane mode **off** on both. Wait up to 3 minutes; open Reports → Today on both | Same orders, net sales and voided count on A and B. "All phones synced" under the summary | |
| 3 | B: void one of **A's** sales (History → open → Void) | Within a minute it shows as voided on A | |
| 4 | A: Products → change a price | Within a minute B shows the new price; a new sale on B uses it | |
| 5 | Reports → Senior/PWD log on each phone | A shows A's names/IDs and "Recorded on B…" for B's; B the reverse. **No phone shows the other phone's names or IDs** | |
| 6 | Each phone: Reports → Close day → count and save | Both closes show on both phones; the combined "All phones" line is right | |
| 7 | Phone B: a **full day** in airplane mode with normal selling, then back online | Everything syncs, no duplicates, totals match on both | |
| 8 | B: Settings → Cloud sync → Sign out… → Sign out | B still shows all its sales and history; chip gone; nothing syncs (a new sale on B doesn't reach A) | |
| 9 | B: sign in again with B's address | B's sales made while signed out reach A; no duplicates | |

## Extra checks
| # | Do this | Expect | Result |
|---|---|---|---|
| X1 | B (staff): try to change a menu price | Today the app still lets staff edit locally. The change must **not** reach A, and B's chip may show a sync error. Note what happens | |
| X2 | iPhone: close the browser or app for a day, open it offline | Still signed in, sales save; syncs when online (HANDOFF_E9 §8 Q4, Q8) | |
| X3 | Any phone: Settings → Backup → Back up now | Backup still works signed in; reminder says "Cloud sync is on…" after 30 days | |

## When you're done
Send Claude the table (or photos of it), plus anything odd: slow syncs, error texts, iPhone quirks. They go into `docs/E9_spike_report.md`.
