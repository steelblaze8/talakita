/**
 * The printer as the app sees it (specs/v4 F8 design notes). One real
 * implementation, WebBluetoothPrinter, and FakePrinter for tests.
 */

/** A printer the phone has been paired with in Chrome. Kept on this phone only. */
export interface PrinterInfo {
  id: string;
  name: string;
}

export interface PrinterAdapter {
  /** False where the browser has no Web Bluetooth (e.g. iPhone): printing is hidden (F8-03). */
  readonly supported: boolean;
  /**
   * Opens Chrome's device chooser (needs a tap). With `name`, the chooser
   * lists only that printer: the one-tap "Reconnect printer" of F8-02.
   * Rejects with a `PrinterCancelled` error when the chooser is closed.
   */
  connect(opts?: { name?: string }): Promise<PrinterInfo>;
  /**
   * Reconnects without the chooser: the printer picked earlier in this
   * session, or (where Chrome has getDevices) the remembered one.
   * Resolves false when that isn't possible.
   */
  reconnect(remembered: PrinterInfo): Promise<boolean>;
  isConnected(): boolean;
  /** Sends the bytes, chunked; rejects if the printer isn't connected or a write fails. */
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  /** Disconnects and lets Chrome forget the permission, where it can. */
  forget(): Promise<void>;
  /** Called when the printer drops (switched off, out of range). Returns the unsubscribe. */
  onDisconnect(listener: () => void): () => void;
}

/** The user closed Chrome's device chooser: not an error, nothing changes. */
export class PrinterCancelled extends Error {
  constructor() {
    super('No printer chosen');
    this.name = 'PrinterCancelled';
  }
}
