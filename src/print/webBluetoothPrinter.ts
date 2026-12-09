/**
 * The one app file that touches navigator.bluetooth (specs/v4 F8 design notes).
 * Spike findings (DECISIONS D73), owner's GOOJPRT PT-210: BLE, advertised as
 * "PT-210", service 0x18F0 / characteristic 0x2AF1, write without response,
 * 100 bytes per write. Other common 58mm printer services are tried after it.
 */
import { PrinterCancelled, type PrinterAdapter, type PrinterInfo } from './adapter.ts';
import { chunkBytes } from './escpos.ts';

/** Service → write characteristic, in the order tried. The first is the PT-210's. */
const PROFILES: readonly { service: BluetoothServiceUUID; characteristic: BluetoothServiceUUID }[] = [
  { service: 0x18f0, characteristic: 0x2af1 },
  { service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', characteristic: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f' },
  { service: '49535343-fe7d-4ae5-8fa9-9fafd205e455', characteristic: '49535343-8841-43f4-a8d4-ecbe34729bb3' },
  { service: 0xff00, characteristic: 0xff02 },
];
const NAME_PREFIXES = ['PT', 'MTP', 'GOOJPRT', 'RPP', 'MPT'];

/** Writes without response larger than this are paced (D78)… */
export const PACE_ABOVE_BYTES = 2048;
/** …by this pause after each 100-byte chunk: at most 5 KB a second. */
export const PACE_MS = 20;

export class WebBluetoothPrinter implements PrinterAdapter {
  readonly supported: boolean;
  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private readonly listeners = new Set<() => void>();
  /** Writes go one at a time, so two prints never interleave. */
  private queue: Promise<void> = Promise.resolve();

  private readonly bluetooth: Bluetooth | undefined;
  private readonly pause: (ms: number) => Promise<void>;

  constructor(
    bluetooth: Bluetooth | undefined = globalThis.navigator?.bluetooth,
    pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {
    this.bluetooth = bluetooth;
    this.supported = !!bluetooth;
    this.pause = pause;
  }

  private readonly handleDisconnect = () => {
    this.characteristic = null;
    for (const l of this.listeners) l();
  };

  async connect(opts: { name?: string } = {}): Promise<PrinterInfo> {
    if (!this.bluetooth) throw new Error('This browser can’t use Bluetooth.');
    let device: BluetoothDevice;
    try {
      device = await this.bluetooth.requestDevice({
        filters: opts.name ? [{ name: opts.name }] : NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
        optionalServices: PROFILES.map((p) => p.service),
      });
    } catch (e) {
      // Chrome rejects with NotFoundError when the chooser is closed.
      if (e instanceof Error && e.name === 'NotFoundError') throw new PrinterCancelled();
      throw e;
    }
    await this.attach(device);
    return { id: device.id, name: device.name ?? 'Printer' };
  }

  async reconnect(remembered: PrinterInfo): Promise<boolean> {
    let device = this.device?.id === remembered.id ? this.device : null;
    if (!device && this.bluetooth?.getDevices) {
      device = (await this.bluetooth.getDevices()).find((d) => d.id === remembered.id) ?? null;
    }
    if (!device) return false;
    await this.attach(device);
    return true;
  }

  private async attach(device: BluetoothDevice): Promise<void> {
    if (!device.gatt) throw new Error('This printer doesn’t support Bluetooth Low Energy.');
    if (this.device !== device) {
      this.device?.removeEventListener('gattserverdisconnected', this.handleDisconnect);
      device.addEventListener('gattserverdisconnected', this.handleDisconnect);
      this.device = device;
    }
    const server = await device.gatt.connect();
    for (const p of PROFILES) {
      try {
        const service = await server.getPrimaryService(p.service);
        this.characteristic = await service.getCharacteristic(p.characteristic);
        return;
      } catch {
        // Not this profile: try the next.
      }
    }
    server.disconnect();
    throw new Error('This printer’s Bluetooth service isn’t one TalaKita knows.');
  }

  isConnected(): boolean {
    return !!this.characteristic && !!this.device?.gatt?.connected;
  }

  write(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const run = this.queue.then(async () => {
      const ch = this.characteristic;
      if (!ch || !this.isConnected()) throw new Error('Printer not connected');
      // A logo is ~12 KB: paced, so the printer's buffer keeps up (D78). Text slips go at full speed (D73).
      const paced = bytes.length > PACE_ABOVE_BYTES && !!ch.properties.writeWithoutResponse;
      for (const part of chunkBytes(bytes)) {
        if (ch.properties.writeWithoutResponse) await ch.writeValueWithoutResponse(part);
        else await ch.writeValueWithResponse(part);
        if (paced) await this.pause(PACE_MS);
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async forget(): Promise<void> {
    const device = this.device;
    this.device = null;
    this.characteristic = null;
    if (!device) return;
    device.removeEventListener('gattserverdisconnected', this.handleDisconnect);
    device.gatt?.disconnect();
    await device.forget?.().catch(() => undefined);
  }

  onDisconnect(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
