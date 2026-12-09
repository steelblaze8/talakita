/**
 * In-memory printer for unit tests (specs/v4 F8 design notes). E2E tests fake
 * navigator.bluetooth instead (e2e/utils/fakeBluetooth.ts), so they exercise
 * WebBluetoothPrinter itself.
 */
import { PrinterCancelled, type PrinterAdapter, type PrinterInfo } from './adapter.ts';

export class FakePrinter implements PrinterAdapter {
  readonly supported: boolean;
  /** The printer the chooser "finds"; null = the user closes the chooser. */
  available: PrinterInfo | null = { id: 'fake-pt210', name: 'PT-210' };
  /** Whether reconnect() works without the chooser (in-session device, or getDevices). */
  silentReconnect = false;
  /** Next write rejects with this message. */
  failNextWrite: string | null = null;
  readonly written: Uint8Array[] = [];
  readonly chooserCalls: ({ name?: string } | undefined)[] = [];
  forgotten = false;
  private connected = false;
  private readonly listeners = new Set<() => void>();

  constructor(opts: { supported?: boolean } = {}) {
    this.supported = opts.supported ?? true;
  }

  async connect(opts?: { name?: string }): Promise<PrinterInfo> {
    this.chooserCalls.push(opts);
    if (!this.available || (opts?.name && opts.name !== this.available.name)) throw new PrinterCancelled();
    this.connected = true;
    return this.available;
  }

  async reconnect(remembered: PrinterInfo): Promise<boolean> {
    if (!this.silentReconnect || this.available?.id !== remembered.id) return false;
    this.connected = true;
    return true;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async write(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    if (!this.connected) throw new Error('Printer not connected');
    if (this.failNextWrite) {
      const message = this.failNextWrite;
      this.failNextWrite = null;
      throw new Error(message);
    }
    this.written.push(bytes);
  }

  async forget(): Promise<void> {
    this.connected = false;
    this.forgotten = true;
  }

  onDisconnect(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Test helper: the printer is switched off. */
  powerOff(): void {
    this.connected = false;
    for (const l of this.listeners) l();
  }

  /** Everything written so far, as text (control bytes included). */
  text(): string {
    return this.written.map((b) => String.fromCharCode(...b)).join('');
  }
}
