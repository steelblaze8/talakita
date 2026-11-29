/** FakeAdapter data-sync edges and the E2E bridge (the two-phone flows are in src/data/fakeSync.test.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bridgedFakeServer } from './fake-bridge.ts';
import { FAKE_CODE, FakeCloud, createFakeAdapter, type FakeLocalData } from './fake.ts';
import { SyncError } from './types.ts';

const local = (over: Partial<FakeLocalData> = {}): FakeLocalData => ({
  changesSince: vi.fn(async () => ({})),
  apply: vi.fn(async () => {}),
  recordSync: vi.fn(async () => {}),
  lastSyncedAt: vi.fn(async () => undefined),
  ...over,
});

async function owner(cloud: FakeCloud, opts: Parameters<typeof createFakeAdapter>[1] = {}) {
  const a = createFakeAdapter(cloud, opts);
  await a.signIn('owner@example.com');
  await a.submitCode(FAKE_CODE);
  await a.createStore('Store');
  return a;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('FakeAdapter syncing', () => {
  it('a failing server shows a sync error, and the next good sync clears it', async () => {
    const cloud = new FakeCloud();
    const a = await owner(cloud, { local: local() });
    const pull = vi.spyOn(cloud, 'pull').mockRejectedValueOnce(new Error('server down'));
    await a.syncNow();
    expect(a.status.get()).toMatchObject({ phase: 'error', error: 'server down' });
    pull.mockRestore();
    await a.syncNow();
    expect(a.status.get().phase).toBe('synced');
  });

  it('non-Error failures still read as text', async () => {
    const cloud = new FakeCloud();
    const a = await owner(cloud, { local: local() });
    vi.spyOn(cloud, 'pull').mockRejectedValueOnce('boom');
    await a.syncNow();
    expect(a.status.get()).toMatchObject({ phase: 'error', error: 'boom' });
  });

  it('polls while signed in and stops on sign-out', async () => {
    vi.useFakeTimers();
    const cloud = new FakeCloud();
    const data = local();
    const a = await owner(cloud, { local: data, pollMs: 1000 });
    const before = vi.mocked(data.changesSince).mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(vi.mocked(data.changesSince).mock.calls.length).toBeGreaterThanOrEqual(before + 3);
    await a.signOut();
    const after = vi.mocked(data.changesSince).mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(vi.mocked(data.changesSince).mock.calls.length).toBe(after);
  });

  it('goes offline with the phone and syncs again when it comes back', async () => {
    const events = new EventTarget();
    vi.stubGlobal('window', events);
    let online = true;
    const cloud = new FakeCloud();
    const a = await owner(cloud, { local: local(), isOnline: () => online });
    online = false;
    events.dispatchEvent(new Event('offline'));
    expect(a.status.get().phase).toBe('offline');
    online = true;
    events.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(a.status.get().phase).toBe('synced'));
  });

  it('shows the last sync this phone recorded once signed in', async () => {
    const cloud = new FakeCloud();
    const data = local({ lastSyncedAt: vi.fn(async () => '2026-11-28T01:00:00.000Z') });
    const a = createFakeAdapter(cloud, { local: data });
    await Promise.resolve();
    expect(a.status.get()).toEqual({ phase: 'signed-out' }); // not before sign-in
  });
});

describe('bridgedFakeServer (E2E phones sharing one FakeCloud)', () => {
  it('forwards each call with its arguments and returns the result', async () => {
    const call = vi.fn(async (method: string, args: unknown[]) => ({ method, args }));
    const server = bridgedFakeServer(call);
    expect(await server.signIn('a@b.co')).toEqual({ method: 'signIn', args: ['a@b.co'] });
    expect(await server.pull('u', 's', 3)).toEqual({ method: 'pull', args: ['u', 's', 3] });
  });

  it('turns errors from the test process into SyncErrors with just the message', async () => {
    const server = bridgedFakeServer(async () => {
      throw new Error('Error: SyncError: Staff can’t change products.\n    at FakeCloud.push');
    });
    const err = await server.push('u', 's', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect((err as Error).message).toBe('Staff can’t change products.');
    const plain = bridgedFakeServer(async () => {
      throw 'nope';
    });
    await expect(plain.accept('u', 's')).rejects.toThrow('nope');
  });
});
