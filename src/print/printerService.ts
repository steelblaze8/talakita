/**
 * Printer connection state for the whole app (specs/v4 F8-01..04). Framework
 * free, so it's unit tested with FakePrinter; the UI reads it through
 * usePrinter(). The chosen printer is remembered on this phone only
 * (localStorage: not synced, not in backups, D75).
 */
import { renderTestSlip } from '../domain/slip.ts';
import { PrinterCancelled, type PrinterAdapter, type PrinterInfo } from './adapter.ts';
import { encodeSlip } from './escpos.ts';

/**
 * unsupported: no Web Bluetooth (F8-03) · none: no printer chosen yet ·
 * disconnected: chosen but not connected (needs Reconnect) · connecting ·
 * connected · printing · error: the last connect or print failed (F8-04).
 */
export type PrinterStatus = 'unsupported' | 'none' | 'disconnected' | 'connecting' | 'connected' | 'printing' | 'error';

export interface PrinterState {
  status: PrinterStatus;
  printer: PrinterInfo | null;
  /** Set with status 'error'. */
  error?: string;
}

/** Where the chosen printer is remembered. */
export interface PrinterMemory {
  load(): PrinterInfo | null;
  save(printer: PrinterInfo): void;
  clear(): void;
}

export const STORAGE_KEY = 'talakita.printer';

export function localPrinterMemory(storage: Storage = localStorage): PrinterMemory {
  return {
    load() {
      try {
        const v = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Partial<PrinterInfo> | null;
        return v && typeof v.id === 'string' && typeof v.name === 'string' ? { id: v.id, name: v.name } : null;
      } catch {
        return null;
      }
    },
    save: (p) => storage.setItem(STORAGE_KEY, JSON.stringify(p)),
    clear: () => storage.removeItem(STORAGE_KEY),
  };
}

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : String(e));

export class PrinterService {
  private state: PrinterState;
  private readonly listeners = new Set<() => void>();
  private readonly adapter: PrinterAdapter;
  private readonly memory: PrinterMemory;

  constructor(adapter: PrinterAdapter, memory: PrinterMemory) {
    this.adapter = adapter;
    this.memory = memory;
    const printer = adapter.supported ? memory.load() : null;
    this.state = { status: !adapter.supported ? 'unsupported' : printer ? 'disconnected' : 'none', printer };
    adapter.onDisconnect(() => {
      if (this.state.printer) this.set({ status: 'disconnected', printer: this.state.printer });
    });
  }

  getState = (): PrinterState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(next: PrinterState): void {
    this.state = next;
    for (const l of this.listeners) l();
  }

  /** On launch: reconnect silently to the remembered printer when Chrome allows it (F8-02). */
  async start(): Promise<void> {
    const { status, printer } = this.state;
    if (status !== 'disconnected' || !printer) return;
    try {
      if (await this.adapter.reconnect(printer)) this.set({ status: 'connected', printer });
    } catch {
      // Stays "disconnected": printing shows Reconnect printer.
    }
  }

  /** Connect printer (F8-01): Chrome's chooser. Closing it changes nothing. */
  async connect(): Promise<void> {
    await this.choose();
  }

  /**
   * Reconnect printer (F8-02): silently if possible, otherwise Chrome's
   * chooser showing only the remembered printer (one tap).
   */
  async reconnect(): Promise<void> {
    const printer = this.state.printer;
    if (!printer) return this.choose();
    const before = this.state;
    this.set({ status: 'connecting', printer });
    try {
      if (await this.adapter.reconnect(printer)) return this.set({ status: 'connected', printer });
    } catch {
      // Fall through to the chooser.
    }
    this.state = before;
    return this.choose({ name: printer.name });
  }

  private async choose(opts?: { name?: string }): Promise<void> {
    if (!this.adapter.supported) return;
    const before = this.state;
    this.set({ status: 'connecting', printer: before.printer });
    try {
      const printer = await this.adapter.connect(opts);
      this.memory.save(printer);
      this.set({ status: 'connected', printer });
    } catch (e) {
      if (e instanceof PrinterCancelled) this.set(before.status === 'error' ? { status: 'disconnected', printer: before.printer } : before);
      else this.set({ status: 'error', printer: before.printer, error: `Couldn’t connect: ${messageOf(e)}` });
    }
  }

  /** Sends bytes; resolves true when the printer took them all (F8-04 shows "printing" meanwhile). */
  async print(bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
    const printer = this.state.printer;
    if (!printer || !this.adapter.isConnected()) {
      if (printer) this.set({ status: 'disconnected', printer });
      return false;
    }
    this.set({ status: 'printing', printer });
    try {
      await this.adapter.write(bytes);
      this.set({ status: 'connected', printer });
      return true;
    } catch (e) {
      this.set({ status: 'error', printer, error: `Printing failed: ${messageOf(e)}` });
      return false;
    }
  }

  /** Test print (F8-01). */
  testPrint(now: Date = new Date()): Promise<boolean> {
    return this.print(encodeSlip(renderTestSlip(this.state.printer?.name ?? 'printer', now.toISOString())));
  }

  /** Forget printer (F8-01): disconnects and clears this phone's memory of it. */
  async forget(): Promise<void> {
    if (!this.adapter.supported) return;
    try {
      await this.adapter.forget();
    } finally {
      this.memory.clear();
      this.set({ status: 'none', printer: null });
    }
  }
}
