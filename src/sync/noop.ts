/** Sync turned off (the default build): the app behaves exactly as before HANDOFF_E9. */
import { SyncError, type SyncAdapter } from './types.ts';
import { Value } from './value.ts';

const off = () => Promise.reject(new SyncError('Cloud sync is not available in this version.'));

export function createNoopAdapter(): SyncAdapter {
  return {
    isEnabled: () => false,
    signIn: off,
    submitCode: off,
    cancelSignIn: () => {},
    signOut: () => Promise.resolve(),
    signInStep: new Value({ kind: 'idle' }),
    user: new Value(null),
    status: new Value({ phase: 'off' }),
    syncNow: () => Promise.resolve(),
    createStore: off,
    store: new Value(null),
    inviteMember: off,
    listMembers: () => Promise.resolve([]),
    removeMember: off,
    invites: new Value([]),
    acceptInvite: off,
    rejectInvite: off,
  };
}
