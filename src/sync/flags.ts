/** Set by E2E tests (addInitScript) to drive the sync screens with the in-memory FakeAdapter. */
export const FAKE_SYNC_FLAG = '__TALAKITA_FAKE_SYNC__';
/**
 * Exposed by E2E tests (exposeFunction): one FakeCloud in the test process that
 * every phone of the test talks to, so two browser contexts share a store.
 */
export const FAKE_CLOUD_BINDING = '__talakitaFakeCloud';
