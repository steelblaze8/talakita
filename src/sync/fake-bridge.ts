/**
 * A FakeServer that forwards every call to the test process (FAKE_CLOUD_BINDING),
 * where one FakeCloud serves all phones of an E2E test. Errors come back as
 * plain Errors and are turned into SyncErrors, so screens show their message.
 */
import type { FakeServer } from './fake.ts';
import { SyncError } from './types.ts';

type Call = (method: string, args: unknown[]) => Promise<unknown>;

export function bridgedFakeServer(call: Call): FakeServer {
  const forward =
    (method: string) =>
    async (...args: unknown[]) => {
      try {
        return await call(method, args);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new SyncError(msg.replace(/^.*?SyncError: /s, '').split('\n')[0] ?? msg);
      }
    };
  const methods = ['signIn', 'createStore', 'storeOf', 'invitesOf', 'invite', 'listMembers', 'removeMember', 'accept', 'reject', 'push', 'pull'] as const;
  return Object.fromEntries(methods.map((m) => [m, forward(m)])) as unknown as FakeServer;
}
