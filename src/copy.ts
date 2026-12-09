/**
 * Copy rules (HANDOFF §1 Positioning). TalaKita is a "Sales Tracker", not a
 * BIR-accredited system. These words must never appear in UI text; the only
 * allowed mention is inside SLIP_FOOTER. Enforced by tests/copy-rules.test.ts
 * and the E2E smoke test.
 */
export const CATEGORY_LABEL = 'Sales Tracker';
export const SLIP_NAME = 'Order slip';
export const SLIP_FOOTER = 'This is not an official receipt/invoice.';

export const BANNED_UI_WORDS = ['POS', 'cash register', 'receipt', 'resibo', 'invoice'] as const;

/** Cloud sync screens (HANDOFF_E9 §6). */
export const SYNC_COPY = {
  intro:
    "Share sales and the menu between your store's phones. Sales still save on this phone first, so selling never waits for the internet. We'll email you a code to sign in.",
  createNote:
    "Creating a store sends this phone's menu, sales and day closes to the cloud. Senior/PWD names and ID numbers stay on this phone.",
  joinNote: "Joining sends this phone's own sales and day closes. The store's menu replaces this phone's menu.",
  signOutNote:
    "Signing out takes the store's sales and menu off this phone. They stay in the cloud and come back when you sign in again. Senior/PWD details and this phone's settings stay here.",
} as const;

/** Bluetooth slip printing (specs/v4 F8). */
export const PRINTER_COPY = {
  /** F8-03: shown instead of every print button where Web Bluetooth is missing (iPhone). */
  needsChrome: 'Printing needs Chrome on Android',
  connectHelp: 'Turn the printer on, then tap Connect printer and choose it in the list. No pairing in Android settings needed.',
  reconnectHelp: 'Chrome asks once each time the app reopens: tap Reconnect printer and choose it.',
} as const;
