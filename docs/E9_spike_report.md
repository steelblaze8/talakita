# E9 Cloud Sync Spike — Report (Dexie Cloud)

**Branch:** `spike/dexie-cloud` (not merged; production unchanged).
**Date:** 2026-11-29.
**Database:** `https://zjt6tirk4.dexie.cloud` (Free plan).
**Details:** `docs/DECISIONS.md` D47–D53. **Owner checklist:** `docs/E9_manual_test.md`.

## Recommendation: **GO, conditionally**: keep Dexie Cloud for a small opt-in beta; don't move to Supabase

**Why go.** Dexie Cloud did the hard part: offline-first sync between phones, which TalaKita's file merge did by hand.
- It worked on the real service with TalaKita's existing data model: our own UUID keys, no ID migration.
- Senior/PWD names and IDs provably never left the phone.
- The app works exactly as before when sync is off or the phone is signed out.

**Why not Supabase now.** Supabase has no offline-first sync. We'd have to build or buy one (e.g. PowerSync or ElectricSQL) plus conflict handling: weeks of work, to solve problems Dexie Cloud already solves.

**The exit path stays open:**
- All provider code sits behind one adapter (`src/sync`), enforced by lint.
- The whole cloud database can be exported (`npx dexie-cloud export`).
- On-prem licences exist (€3,495 / €7,995 one-time) if we ever need to self-host.

**Conditions before a beta with real stores** (none are blockers; all are known work):
1. **Real-phone run:** the owner runs `docs/E9_manual_test.md` on two real phones, one an iPhone, including a full day offline.
2. **Questions for Dexie support:**
   - (a) May one login be used on several phones of a store?
   - (b) What is the supported way to delete a store (our delete was accepted but didn't take)?
   - (c) How do we move users from *evaluation* to *production* seats automatically?
3. **Before real stores:**
   - **seats:** a process for assigning production seats (see "Cost" below; evaluation users stop syncing after 30 active days);
   - **staff screens:** hide menu and settings editing on staff phones (today they can edit locally; the service undoes it, which is confusing);
   - **sign-ups:** restrict sign-up to invited emails (by default anyone can create an evaluation account);
   - **store deletion:** no "delete store" button, since deleting a store wipes its data from every phone.
4. **Hosting:** a stable HTTPS address for the sync build. Production stays sync-off until the owner approves; the spike preview is a temporary tunnel.
5. **Backups:** keep the file backup (monthly reminder while syncing). The cloud is not the only copy, and Senior/PWD details exist only on the phone that took them.

## Success criteria (HANDOFF_E9 §10)
| # | Criterion | Result |
|---|---|---|
| 1 | Two phones offline, sell, reconnect → identical totals | ✅ Unit (two real local databases through the fake cloud) and **live**: owner + staff phones end with identical Reports summaries. Real phones: owner checklist step 1–2 |
| 2 | A void on B shows on A | ✅ Live (staff voids an owner sale) and E2E |
| 3 | A menu edit on one phone appears on the other | ✅ Owner → staff (unit, E2E); staff edits are refused (live: the service undoes them) |
| 4 | Existing local data survives first sign-in, no duplicates | ✅ Live (existing sale and menu uploaded, then moved into the store) and unit (re-sign-in: no duplicates) |
| 5 | Senior/PWD details stay on the phone | ✅ Proven three ways, live: every sync request captured (name/ID never present), the local change log for that table stays empty, and the server export has no such table data |
| 6 | Existing tests pass; E7 rules; addon only in `src/sync` + `db.ts` | ✅ Lint-enforced. 849 unit tests (sync code ≥ 90% coverage), 166 E2E on Pixel 7 + iPhone 14, live suite passes |
| 7 | §8 questions answered | ✅ below; two need Dexie support, two need the owner's phones |

## What worked
- **Accounts:** email + one-time code sign-in on TalaKita's own screens.
- **First upload:** a phone's existing data goes up on first sign-in.
- **Stores:** a store is a Dexie Cloud *realm*. The owner invites by email; staff accept in the app.
- **Roles:**
  - staff can sell, void, print and close their day;
  - only owners change the menu and settings, which the service enforces.
- **Status chip:** "Synced · 2 min ago", "Offline · 5 sales waiting to sync", "Sync error · tap for details", with a detail sheet and Sync now.
- **Reports coverage line:** "All phones synced" / "Ben's phone last synced yesterday 6:12 PM".
- **Senior/PWD log on other phones:** "Recorded on Ana's phone" instead of the name.
- **Sync on and off:** turning it on keeps the existing `talakita` database; turning it off again loses nothing.
- **Sign-out:** keeps everything on the phone (requirement §6.1).

## What didn't work out of the box (all fixed or worked around in the spike)
| Problem found | Fix |
|---|---|
| Default `nameSuffix` would rename the database: a phone with sales would open empty | `nameSuffix: false` (pinned by a test with the real addon) |
| `logout()` clears **every** table, phone-only data included; switching user does too | Sign-out refuses while changes are unsent, and puts everything back afterwards. Before the next sign-in, the kept copies are dropped so old versions can't overwrite newer edits |
| New records go to the user's private realm, invisible to the store's other phones (seen live) | Hooks put new records into the current store; records made signed out or before joining are claimed into it (checked live) |
| Writing "last synced" after each sync caused a sync loop (every ~12 s) | Written at most every 5 minutes |
| The production CSP (`connect-src 'self'`) blocks all sync | Sync builds allow exactly the configured database (https + wss) |
| Sign-in codes are 8 letters and digits; the screen asked for 6 digits on a number pad | Fixed |
| Deleting a store: accepted, but the store came back | Unresolved → Dexie support. Also: deletion removes the store's data from every phone |
| A staff user can be in only one store in our screens | Fine for now (store picker later if needed) |

## Answers to HANDOFF_E9 §8
1. **UUID keys?** Yes. Our own string UUIDs work as primary keys on synced tables; no Dexie id format needed and no migration. Rules: no auto-increment, never change a primary key. Impact on a future migration: none; ids carry over.
2. **Tables excluded from sync, and proof for Senior/PWD details:**
   - **Mechanism:** the `unsyncedTables` option. `beneficiaries`, `deviceSettings` and `meta` are excluded.
   - **Schema change:** v4 moved Senior/PWD details out of `orders` into the local `beneficiaries` table.
   - **Proof, live:**
     - a fetch/request spy on every sync request found the name/ID nowhere;
     - Dexie's change log for that table stays empty;
     - `npx dexie-cloud export` of the server holds no such data.
   - **Proof, in tests:** unit and E2E assert the same with the fake cloud.
3. **Menu editing owner-only?** Yes, via per-member permissions: staff may add sales, day closes and their sync row, and change only the void/print fields of orders. Live, a staff price change never reached the owner, and the service restored the store's price on the staff phone. The UI should still hide menu editing on staff phones (condition 3).
4. **Sessions offline for days?** Docs: long-lived tokens backed by a per-device key, lasting "months or until the user logs out". The app is fully usable signed out or offline, and sales always save locally first. **Not yet measured** on a real phone over days: owner checklist X2 and step 7.
5. **Export the store's cloud data?** Yes. `npx dexie-cloud export` downloads the whole database (zipped NDJSON per realm and table; tried in the spike). It needs the database's client key (kept git-ignored on the owner's PC). Phone-side file backups keep working too.
6. **Shared login?**
   - **Terms:** dexie.org/terms is silent on one login on several devices; it only makes the account holder responsible for its activity. **Ask Dexie support.**
   - **If allowed:** a store could use 1 seat instead of 1 per person, at about a third of the cost.
   - **Attribution:** unaffected, because every sale carries the phone's own `deviceId` and `staffName`.
   - **What we'd give up:** owner vs staff permissions within that store.
7. **Free-tier limits, paid price** ([dexie.org/pricing](https://dexie.org/pricing)):
   - **Hit during the spike:** none. One real user (the owner's test address); demo users don't count.
   - **Free plan:** 3 production users, unlimited evaluation users, 10 simultaneous connections, 50 syncs per 5 min per user, 25 MB object storage.
   - **Pro:** €0.12 per user per month, sold as €3/month per 25 seats; 1 GB object storage per 25 seats; 200 connections per 100 users; 200 syncs per 5 min per user.
   - **Catch: evaluation users.** A new sign-in is an *evaluation* user for 30 active days, then the app keeps working but **stops syncing** until that user is upgraded to a production seat (by hand in Dexie's management app, or via their API).
8. **iPhone Safari / installed app?**
   - **Emulation:** the iPhone 14 (WebKit) E2E project passes, including the sync screens.
   - **Background sync:** Dexie's periodic background sync is Chromium-only. The spike syncs while the app is open (WebSocket + on open + on reconnect), which suits a seller with the app open.
   - **Storage eviction:** Safari may clear site storage after 7 days without use for sites **not** added to the Home Screen. With sync on, sales come back from the cloud, but Senior/PWD details (phone-only) would not. Keep recommending "Add to Home Screen" and the file backup.
   - **Not yet tested:** a real iPhone (owner checklist).

## Cost estimate (Dexie Cloud Pro, prices as of 2026-11-29)
Assumes each store has 1 owner + 2 staff, each with their own email, all upgraded to production seats. Seats are counted across **the whole TalaKita database**, not per store.

Storage: a sale with two items is about 1 KB. A store with 100 sales a day adds about 3 MB a month, so the included 1 GB per 25 seats lasts years.

| Stores | Production users | Plan | Monthly cost | Per store |
|---|---|---|---|---|
| 1 | 3 | Free (3 seats, 25 MB ≈ 8 months of sales at 100/day) | €0 at first; then Pro €3 | €0–3 |
| 10 | 30 | Pro, 2 × 25 seats | **€6** | €0.60 |
| 50 | 150 | Pro, 6 × 25 seats | **€18** | €0.36 |

- **With a shared login per store** (if Dexie allows it): 1 seat per store, so 10 stores ≈ €3 and 50 stores ≈ €6.
- **Self-hosting** (on-prem Business): €3,495 one-time plus our own server costs; only worth it far beyond 50 stores.

## What the spike added (for the build-out)
- **Code:**
  - `src/sync` (adapter contract, Dexie Cloud, Noop, Fake + bridge);
  - schema v4 (store/device settings split, local Senior/PWD table, phone-sync rows);
  - sign-in, store, invite and sign-out screens;
  - status chip, coverage line, backup reminder wording.
- **Tests:**
  - adapter contract and Dexie-adapter mapping;
  - two-phone sync through a fake cloud;
  - E2E with two phones sharing one fake cloud;
  - a live suite (`npm run e2e:live`) with demo users.
- **Tooling:** sync-on preview build (`npm run spike:build` / `spike:serve`) behind a temporary tunnel.
- **Dexie Cloud-specific surface** (the migration checklist, D49):
  - the addon;
  - `db.cloud.*`;
  - the `realms` / `members` tables;
  - `realmId` / `owner` fields;
  - member `permissions`;
  - the `unauthorized` user id.

## Owner to-do
1. Run `docs/E9_manual_test.md` on two phones and send the results.
2. Ask Dexie support the three questions in condition 2.
3. Decide: proceed to a beta build-out (conditions 3–5), or stop here.
4. Housekeeping:
   - when done, remove the tunnel address from the allowed origins (`npx dexie-cloud whitelist -D <address>`);
   - stop the two preview terminals;
   - the live-test demo users and test stores can stay; they are test data only.
