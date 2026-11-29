# TalaKita — E9 Cloud Sync Spike (Dexie Cloud)

**Goal:** prove that Dexie Cloud can sync TalaKita between phones while the app stays fully usable offline, **without locking TalaKita to Dexie Cloud**. This is a **spike on a branch**: production on `main` is not changed until the owner approves.

**Prerequisite:** handoff v3 (E7 page objects, E6, E8) is merged, so the new tests follow the E7 rules.

**How to work**
1. Save this file as `docs/HANDOFF_E9_sync_spike.md`. Work on branch `spike/dexie-cloud`.
2. **Verify every Dexie Cloud API against the current official docs (dexie.org/cloud/docs) before using it.** API names in this document describe intent; where they disagree with the docs, the docs win. Note any difference in `docs/DECISIONS.md`.
3. Pause and summarize for the owner after each milestone (§9), and stop at the end of the spike with a written recommendation (§10).

---

## 1. Owner actions (the owner does these; Claude Code guides)
- **Create the Dexie Cloud database** with the owner's developer email `jgg.projectbuilds@gmail.com`. Claude Code runs `npx dexie-cloud create` (or the current equivalent), and the owner enters the one-time code from that inbox.
- **Allow the app's origins** in Dexie Cloud:
  - `http://localhost:<port>` (dev),
  - the spike preview URL (§7),
  - later, the production GitLab Pages URL.
- **Secrets:** the client ID/secret file the CLI creates (e.g. `dexie-cloud.key`, `dexie-cloud.json`):
  - must be in `.gitignore` **before** it's created, and never committed,
  - if CI needs it, store it as a **masked, protected GitLab CI/CD variable**.

  The database URL is not secret and can go in `VITE_DEXIE_CLOUD_URL`.
- **Test identities** (Gmail aliases, all arriving in one inbox):
  - `jgg.projectbuilds+storeA@gmail.com` is the store owner,
  - `jgg.projectbuilds+phoneB@gmail.com` is the invited staff member.
- **Two real phones** for the manual sync test.
- **Terms check:** read the Dexie Cloud terms on whether one shared login per store (all phones signing in with the store's email) is allowed. Record the answer (§8).

---

## 2. Principles
- **Offline-first is non-negotiable.** Every write goes to local Dexie first. **A sale never waits for the network or for sync.**
- **Sync is optional.** Behind a feature flag (`VITE_SYNC_ENABLED`, default `false`) and, at runtime, only after the user signs in. A signed-out app behaves exactly like today.
- **Keep the existing safety nets:** JSON backup/restore, CSV export and file merge all keep working, signed in or not.
- **Portability:** Dexie Cloud is reached only through one sync adapter (§3).

---

## 3. Sync adapter (portability guardrail)
- Create `src/sync/` with an interface, for example:
  ```ts
  interface SyncAdapter {
    isEnabled(): boolean;
    signIn(email: string): Promise<void>;     // starts OTP flow
    signOut(): Promise<void>;
    currentUser(): SyncUser | null;
    status(): Observable<SyncStatus>;          // 'offline' | 'syncing' | 'synced' | 'error', lastSyncedAt, pendingCount
    syncNow(): Promise<void>;
    createStore(name: string): Promise<StoreRef>;
    inviteMember(storeId: string, email: string): Promise<void>;
    listMembers(storeId: string): Promise<Member[]>;
    removeMember(storeId: string, memberId: string): Promise<void>;
  }
  ```
- Implementations:
  - `DexieCloudAdapter`, the only file that imports `dexie-cloud-addon`,
  - `NoopAdapter`, for when sync is disabled,
  - `FakeAdapter`, for tests.
- **Only `src/sync/` and the Dexie database setup file may import `dexie-cloud-addon`.** Enforce it with an ESLint `no-restricted-imports` rule.
- Screens and domain code use the adapter through a React context or hook, never Dexie Cloud directly.
- Keep TalaKita's own UUIDs as primary keys if Dexie Cloud allows globally unique string keys (verify). Keep sharing fields (realm/store id, owner) **separate from business fields**, and never use them in domain logic.
- In `docs/DECISIONS.md`, list **every Dexie Cloud-specific field, table or concept** used. This becomes the migration checklist for a future move to another provider (likely Supabase).

---

## 4. What syncs and what stays on the phone

| Data | Sync | Notes |
|---|---|---|
| `products` (incl. option groups) | **Yes** | Replaces the "menu owner phone" export/import. Keep menu file import/export for offline setups. |
| `orders` | **Yes** | Append-only; `deviceId` and `staffName` stay on the order for attribution. |
| `orderItems` | **Yes** | |
| `dayCloses` | **Yes** | |
| Store settings: `businessName`, `taxRegime`, `taxBase` | **Yes** | Move into a synced `storeSettings` table. |
| Device settings: `deviceId`, `staffName`, `menuOwner`, `onboardingDone`, `lastBackupAt` | **No** | Move into a local-only `deviceSettings` table. |
| **Senior/PWD beneficiary name and ID** | **No (local only)** | Personal data. See below. |
| `meta` | **No** | |

**Senior/PWD details must not reach the cloud**
- Beneficiaries are currently embedded in `orders.beneficiaries`, which would sync. Move them to a **local-only `beneficiaries` table** keyed by `orderId` (schema migration, §5).
- The order keeps only non-personal fields: discount type per line and amounts.
- The Senior/PWD log and its CSV read names and IDs from the local table. On another phone, the log shows the discounted orders with name/ID shown as "Recorded on <staffName>'s phone".
- JSON backup still includes beneficiaries (it's a file the user controls).
- Use Dexie Cloud's mechanism for excluding tables from sync (verify the current option, e.g. an unsynced-tables setting) and add a test proving beneficiaries never appear in sync traffic.

---

## 5. Schema version 3
- New version with migrations:
  - split `settings` into `storeSettings` (synced) and `deviceSettings` (local),
  - move `orders.beneficiaries` into the `beneficiaries` table,
  - add any Dexie Cloud-required fields (realm id/owner) as **separate** fields (verify).
- JSON backup bumps to `schemaVersion: 3`. v1 and v2 backups must still import (migrate forward in memory). Merge rules are unchanged: upsert by id, later `updatedAt` wins.
- Tests: upgrade from a v2 database; import v1 and v2 backups into v3; round-trip a v3 backup; beneficiaries preserved locally after migration.

---

## 6. Accounts, stores and the first sign-in

### 6.1 Sign-in
- Settings → **Cloud sync** (only when `VITE_SYNC_ENABLED`):
  - explanation (what syncs, what stays on the phone, that it's optional),
  - email field → one-time code, using Dexie Cloud's built-in OTP flow (verify current UI hooks), styled to match TalaKita.
- Signing out keeps all local data on the phone. Sync just stops.

### 6.2 Store and members
- The **first owner sign-in** creates a store (a shared space for the store's data) named after `businessName`, and moves this phone's existing data into it.
- The owner can **invite** staff by email, see members, and remove a member.
- An invited staff member signs in on their phone, accepts the invite, and gets the store's menu, orders and closes.
- **[Claude Code: choose]** the Dexie Cloud concepts to model a store (e.g. a realm with members and roles; verify). Record the mapping in `docs/DECISIONS.md`.
- Roles for the spike:
  - owner: everything,
  - staff: record sales, void with reason, close their own day, read the menu.

  Menu editing is owner-only **[Claude Code: confirm feasible; otherwise allow both and note it]**.

### 6.3 First sign-in with existing local data
- This phone's existing data (from before sync) uploads **once**, keeping its UUIDs, with **no duplicates** if it's retried or the phone goes offline halfway.
- When a **second phone** with its own local data (e.g. from file-merge days) joins the store, its data is added too. Records already in the store (same UUID) follow the newer-`updatedAt` rule. **No duplicates.**
- Show a progress and summary screen: "Uploaded 412 orders, 18 products. 0 conflicts."

---

## 7. Sync UX and behaviour
- **Status chip** in the header or bottom bar:
  - "Synced · 2 min ago",
  - "Syncing…",
  - "Offline · 5 sales waiting to sync",
  - "Sync error · tap for details".

  Tapping it opens a detail sheet with a **Sync now** button.
- Sync on app open, when the connection returns, and periodically while online. Use Dexie Cloud's defaults (verify), and also request background/periodic sync when supported.
- **Never block** saving a sale, voiding, or closing a day on sync.
- Reports and the daily summary should say whether the totals include every phone ("All phones synced") or not ("Phone B last synced yesterday 6:12 PM"), so the seller knows if they're complete.
- Keep the backup reminder, but word it differently when signed in: "Cloud sync is on. A file backup is still recommended monthly." **[Claude Code: choose]** the cadence.
- **Spike preview deploy:** phones need HTTPS for the service worker. **[Claude Code: choose]** how to get the spike build onto real phones (e.g. a GitLab Pages path for the branch, a GitLab environment, or a temporary Cloudflare Pages preview), and give the URL to the owner to add as an allowed origin. Production Pages stays on `main` without sync.

---

## 8. Open questions the spike must answer (write the answers in `docs/DECISIONS.md`)
1. Does Dexie Cloud accept our UUID string primary keys, or does it require its own id format? Impact on migration?
2. How are tables excluded from sync, and is it proven that beneficiaries never leave the phone?
3. Can menu editing be limited to the owner?
4. How do sign-in sessions behave offline for days (does the app stay usable and signed in)?
5. Can a whole store's cloud data be **exported** (CLI or API), for backups and future migration?
6. **Shared login:** do the terms allow one login per store on several phones? If yes, how does it affect the per-user count and the attribution we already have (`staffName`, `deviceId`)?
7. Free tier limits hit during the spike (users, storage, anything else), and the paid tier price per user per month. Link the pricing page.
8. Any problems on iPhone Safari or the installed PWA (storage, background sync).

---

## 9. Tests

### 9.1 Unit
- Adapter contract tests that `DexieCloudAdapter` (where testable), `FakeAdapter` and `NoopAdapter` all pass.
- Settings split and beneficiaries migration.
- "Totals include all phones" logic from per-device last-synced times.
- Pending-count calculation.

### 9.2 E2E (follow E7 rules: page objects, fixtures, tags)
- **Default suite (CI)** uses `FakeAdapter`, simulating two phones sharing a fake store in two contexts:
  - sign-in flow UI,
  - status chip states (offline → pending count → synced),
  - a sale while offline never blocks,
  - second phone receives the menu and orders,
  - void propagation,
  - beneficiaries absent from synced payloads,
  - sign-out keeps local data,
  - first-sign-in upload with no duplicates,
  - an app with sync disabled behaves exactly like before.
- **`@sync-live` suite (manual, not in CI):** runs against a dedicated **test** Dexie Cloud database with the test aliases. Use Dexie Cloud's test/demo-user support if available (verify), otherwise run it semi-manually with OTP codes. Covers the same core flows against the real service.
- **Manual real-phone checklist** (Claude Code writes it as `docs/E9_manual_test.md`, the owner runs it):
  1. Phones A and B both offline; record 5 sales on each, including one Senior/PWD and one void.
  2. Reconnect both → totals identical on both phones within a few minutes.
  3. Void on B → appears on A.
  4. Price edit on the menu on A → appears on B.
  5. Senior/PWD name/ID visible only on the phone that recorded it.
  6. Day close on each phone → both visible, combined line correct.
  7. Airplane mode for a full day of sales → syncs cleanly afterwards.
  8. Sign out on B → B keeps its data, stops syncing.

---

## 10. Spike exit — success criteria and deliverable
**Success when:**
1. Two phones, both offline, record sales, reconnect, and show **identical totals**.
2. A void on phone B shows up on phone A.
3. A menu edit on one phone appears on the other.
4. Existing local data survives the first sign-in **with no duplicates**.
5. Senior/PWD details are proven to stay on the phone.
6. All existing tests pass; new tests follow E7; `dexie-cloud-addon` imports are confined to `src/sync/`.
7. The §8 questions are answered.

**Deliverable:** a short `docs/E9_spike_report.md` with:
- what worked and what didn't,
- answers to §8,
- cost estimate for 1, 10 and 50 stores,
- a **go / no-go recommendation**, including whether to keep Dexie Cloud or move to the Supabase fallback,
- the remaining work to ship sync to production (paid tier gating, onboarding copy, privacy note update).

**Do not merge to `main` or enable sync in production** without the owner's approval.
