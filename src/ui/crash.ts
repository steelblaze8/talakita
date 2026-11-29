/** Classifies an error caught by the app's error boundary (pure, unit-tested). */

export type CrashKind = 'storage' | 'screen';

export interface CrashInfo {
  kind: CrashKind;
  /** One line for the "Details" box, e.g. "OpenFailedError: blocked". */
  detail: string;
}

/**
 * Errors that mean this phone's IndexedDB can't be opened or used (private
 * browsing, blocked site data, full storage, failed upgrade). Dexie error
 * names plus the DOMException names IndexedDB itself throws.
 */
const STORAGE_ERROR_NAMES = new Set([
  'OpenFailedError',
  'DatabaseClosedError',
  'MissingAPIError',
  'UpgradeError',
  'VersionError',
  'VersionChangeError',
  'InvalidStateError',
  'QuotaExceededError',
  'SecurityError',
]);

function nameOf(e: unknown): string {
  return typeof e === 'object' && e !== null && 'name' in e && typeof e.name === 'string' ? e.name : '';
}

function messageOf(e: unknown): string {
  if (typeof e === 'object' && e !== null && 'message' in e && typeof e.message === 'string') return e.message;
  return typeof e === 'string' ? e : '';
}

export function classifyCrash(error: unknown): CrashInfo {
  const inner = typeof error === 'object' && error !== null && 'inner' in error ? error.inner : undefined;
  const storage = STORAGE_ERROR_NAMES.has(nameOf(error)) || STORAGE_ERROR_NAMES.has(nameOf(inner));
  const name = nameOf(error) || 'Error';
  const message = messageOf(error);
  return { kind: storage ? 'storage' : 'screen', detail: message ? `${name}: ${message}` : name };
}
