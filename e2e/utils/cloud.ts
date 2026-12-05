/**
 * Real Dexie Cloud helpers for @sync-live. The dev server serves the app's
 * sources, so a test can reach the app's own database object.
 */
import type { Page, Request } from '@playwright/test';
import { ITEM_EDIT_FIELDS, ORDER_UNPAID_FIELDS, STAFF_TABLES } from '../../src/sync/permissions.ts';

/** The bits of the app's database these helpers use. */
interface LiveTable {
  toArray(): Promise<{ realmId: string; owner?: string }[]>;
  bulkDelete(keys: string[]): Promise<void>;
  where(index: string): { anyOf(keys: string[]): { delete(): Promise<number> } };
}
interface LiveDb {
  cloud: {
    currentUserId: string;
    login(hints: { grant_type: 'demo'; email: string }): Promise<unknown>;
    logout(options: { force: boolean }): Promise<void>;
    sync(options: { wait: boolean; purpose: 'pull' | 'push' }): Promise<void>;
  };
  table(name: string): LiveTable;
}
interface LiveData {
  openDb(): Promise<LiveDb>;
  listProducts(db: LiveDb): Promise<{ id: string; name: string }[]>;
  repriceProduct(db: LiveDb, id: string, priceCentavos: number): Promise<unknown>;
}

/** Runs `fn` in the page with the app's data module (the dev server serves it). */
function withData<A, R>(page: Page, fn: (data: LiveData, arg: A) => Promise<R>, arg: A): Promise<R> {
  return page.evaluate(
    async ({ source, arg: a }) => {
      const path = '/src/data/index.ts';
      const data = (await import(/* @vite-ignore */ path)) as LiveData;
      const run = new Function(`return (${source})`)() as (d: LiveData, x: unknown) => Promise<unknown>;
      return run(data, a);
    },
    { source: fn.toString(), arg },
  ) as Promise<R>;
}

/** Signs in a Dexie Cloud demo user (no email, no code). */
export async function signInDemo(page: Page, email: string): Promise<void> {
  await withData(page, async (data, e: string) => {
    await (await data.openDb()).cloud.login({ grant_type: 'demo', email: e });
  }, email);
}

/** Changes a product's price straight in the database (what a staff phone could do). */
export async function setPrice(page: Page, productName: string, centavos: number): Promise<void> {
  await withData(page, async (data, { name, price }: { name: string; price: number }) => {
    const db = await data.openDb();
    const p = (await data.listProducts(db)).find((x) => x.name === name);
    if (!p) throw new Error(`no product ${name}`);
    await data.repriceProduct(db, p.id, price);
  }, { name: productName, price: centavos });
}

/**
 * The demo owner's store, made on first use and kept between runs: Dexie Cloud
 * didn't delete a store when asked (D52), and deleting one would remove its data
 * from every phone. Makes sure the staff user is invited. Returns the store name,
 * the one the app picks (first by name).
 */
export async function ensureStore(page: Page, staffEmail: string): Promise<string> {
  // The app's staff permissions (specs/v4 F6-06), so the live store matches what the app grants.
  const permissions = {
    add: [...STAFF_TABLES],
    update: { orders: [...ORDER_UNPAID_FIELDS], orderItems: [...ITEM_EDIT_FIELDS], phoneSyncs: '*' },
  };
  return withData(page, async (data, { staff, permissions: perms }: { staff: string; permissions: object }) => {
    const db = await data.openDb();
    await db.cloud.sync({ wait: true, purpose: 'pull' });
    const me = db.cloud.currentUserId;
    const owned = (await db.table('realms').toArray())
      .filter((r) => r.owner === me && r.realmId !== me)
      .sort((x, y) => String((x as { name?: string }).name).localeCompare(String((y as { name?: string }).name)));
    let realm = owned[0] as { realmId: string; name?: string } | undefined;
    if (!realm) {
      const name = 'TalaKita live test store';
      const realmId = (await (db.table('realms') as unknown as { add(r: object): Promise<string> }).add({ name, represents: 'a TalaKita store' })) as string;
      realm = { realmId, name };
    }
    const memberTable = db.table('members') as unknown as {
      toArray(): Promise<{ id: string; realmId: string; email?: string; permissions?: object }[]>;
      add(r: object): Promise<string>;
      update(id: string, changes: object): Promise<number>;
    };
    const member = (await memberTable.toArray()).find((m) => m.realmId === realm!.realmId && m.email === staff);
    if (!member) {
      await memberTable.add({ realmId: realm.realmId, email: staff, invite: true, permissions: perms });
    } else if (JSON.stringify(member.permissions) !== JSON.stringify(perms)) {
      // Membership persists between runs: bring an older member up to today's permissions.
      await memberTable.update(member.id, { permissions: perms });
    }
    await db.cloud.sync({ wait: true, purpose: 'push' });
    return realm.name ?? '';
  }, { staff: staffEmail, permissions });
}

/** Accepts every open invitation of the signed-in user (none after the first run: membership persists). */
export async function acceptInvites(page: Page): Promise<number> {
  return withData(page, async (data) => {
    const db = (await data.openDb()) as unknown as {
      cloud: {
        sync(o: { wait: boolean; purpose: 'pull' }): Promise<void>;
        invites: { subscribe(next: (v: { accepted?: Date; rejected?: Date; accept(): Promise<void> }[]) => void): { unsubscribe(): void } };
      };
    };
    await db.cloud.sync({ wait: true, purpose: 'pull' });
    const list = await new Promise<{ accepted?: Date; rejected?: Date; accept(): Promise<void> }[]>((resolve) => {
      const sub = db.cloud.invites.subscribe((v) => {
        resolve(v);
        queueMicrotask(() => sub.unsubscribe());
      });
    });
    const open = list.filter((i) => !i.accepted && !i.rejected);
    for (const i of open) await i.accept();
    return open.length;
  }, undefined);
}

/** Collects every request body this page sends to the sync server. */
export function recordSyncTraffic(page: Page): string[] {
  const bodies: string[] = [];
  page.on('request', (r: Request) => {
    if (r.url().includes('.dexie.cloud')) bodies.push(r.postData() ?? '');
  });
  return bodies;
}
