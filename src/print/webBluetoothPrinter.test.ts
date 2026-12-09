import { describe, expect, it } from 'vitest';
import { PrinterCancelled } from './adapter.ts';
import { PACE_ABOVE_BYTES, PACE_MS, WebBluetoothPrinter } from './webBluetoothPrinter.ts';

const uuid16 = (n: number) => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
const norm = (u: BluetoothServiceUUID) => (typeof u === 'number' ? uuid16(u) : u);

/** A pretend BLE printer exposing `services` (service → characteristic uuids). */
function fakeBluetooth(services: Record<string, string>, opts: { name?: string; getDevices?: boolean; cancel?: boolean } = {}) {
  const writes: number[] = [];
  const requests: RequestDeviceOptions[] = [];
  const device = Object.assign(new EventTarget(), {
    id: 'dev-1',
    name: opts.name ?? 'PT-210',
    forgot: false,
    gatt: {
      connected: false,
      async connect() {
        this.connected = true;
        return this;
      },
      disconnect() {
        this.connected = false;
      },
      getPrimaryServices: async () => [],
      async getPrimaryService(s: BluetoothServiceUUID) {
        const ch = services[norm(s)];
        if (!ch) throw new Error('NotFoundError: no service');
        return {
          uuid: norm(s),
          isPrimary: true,
          getCharacteristics: async () => [],
          async getCharacteristic(c: BluetoothServiceUUID) {
            if (norm(c) !== ch) throw new Error('no characteristic');
            return {
              uuid: ch,
              properties: { read: false, write: true, writeWithoutResponse: true, notify: false, indicate: false, broadcast: false },
              writeValueWithoutResponse: async (v: BufferSource) => void writes.push((v as Uint8Array).byteLength),
              writeValueWithResponse: async (v: BufferSource) => void writes.push((v as Uint8Array).byteLength),
            };
          },
        };
      },
    },
    async forget() {
      this.forgot = true;
    },
  });
  const bluetooth: Bluetooth = {
    getAvailability: async () => true,
    async requestDevice(o) {
      requests.push(o);
      if (opts.cancel) throw Object.assign(new Error('User cancelled the requestDevice() chooser.'), { name: 'NotFoundError' });
      return device as unknown as BluetoothDevice;
    },
    ...(opts.getDevices ? { getDevices: async () => [device as unknown as BluetoothDevice] } : {}),
  };
  return { bluetooth, device, writes, requests };
}

const PT210 = { [uuid16(0x18f0)]: uuid16(0x2af1) };

describe('WebBluetoothPrinter (specs/v4 F8, D73)', () => {
  it('[F8-01] connects by name prefix, uses 0x18F0 / 0x2AF1 and writes 100 bytes at a time', async () => {
    const bt = fakeBluetooth(PT210);
    const printer = new WebBluetoothPrinter(bt.bluetooth);
    expect(printer.supported).toBe(true);
    expect(await printer.connect()).toEqual({ id: 'dev-1', name: 'PT-210' });
    expect(bt.requests[0]).toMatchObject({ filters: expect.arrayContaining([{ namePrefix: 'PT' }]) });
    expect(printer.isConnected()).toBe(true);
    await printer.write(new Uint8Array(250));
    expect(bt.writes).toEqual([100, 100, 50]);
  });

  it('[F8-20] a large write (a logo) is paced; a text slip is not', async () => {
    const bt = fakeBluetooth(PT210);
    const pauses: number[] = [];
    const printer = new WebBluetoothPrinter(bt.bluetooth, async (ms) => void pauses.push(ms));
    await printer.connect();
    await printer.write(new Uint8Array(PACE_ABOVE_BYTES));
    expect(pauses).toEqual([]);
    await printer.write(new Uint8Array(PACE_ABOVE_BYTES + 1));
    expect(pauses).toHaveLength(21);
    expect(new Set(pauses)).toEqual(new Set([PACE_MS]));
  });

  it('[F8-01] falls back to the other known printer services', async () => {
    const bt = fakeBluetooth({ [uuid16(0xff00)]: uuid16(0xff02) }, { name: 'MTP-II' });
    const printer = new WebBluetoothPrinter(bt.bluetooth);
    await printer.connect();
    await printer.write(new Uint8Array(3));
    expect(bt.writes).toEqual([3]);
  });

  it('[F8-01] an unknown printer is refused, and a closed chooser is a cancel, not an error', async () => {
    await expect(new WebBluetoothPrinter(fakeBluetooth({}).bluetooth).connect()).rejects.toThrow('isn’t one TalaKita knows');
    await expect(new WebBluetoothPrinter(fakeBluetooth(PT210, { cancel: true }).bluetooth).connect()).rejects.toBeInstanceOf(PrinterCancelled);
  });

  it('[F8-02] Reconnect asks the chooser for the remembered name only', async () => {
    const bt = fakeBluetooth(PT210);
    await new WebBluetoothPrinter(bt.bluetooth).connect({ name: 'PT-210' });
    expect(bt.requests[0]).toMatchObject({ filters: [{ name: 'PT-210' }] });
  });

  it('[F8-02] reconnects without the chooser: the same device this session, or via getDevices', async () => {
    const bt = fakeBluetooth(PT210);
    const printer = new WebBluetoothPrinter(bt.bluetooth);
    expect(await printer.reconnect({ id: 'dev-1', name: 'PT-210' })).toBe(false); // nothing known, no getDevices
    await printer.connect();
    bt.device.gatt.disconnect();
    bt.device.dispatchEvent(new Event('gattserverdisconnected'));
    expect(printer.isConnected()).toBe(false);
    expect(await printer.reconnect({ id: 'dev-1', name: 'PT-210' })).toBe(true);
    expect(bt.requests).toHaveLength(1);

    const withGetDevices = fakeBluetooth(PT210, { getDevices: true });
    expect(await new WebBluetoothPrinter(withGetDevices.bluetooth).reconnect({ id: 'dev-1', name: 'PT-210' })).toBe(true);
    expect(withGetDevices.requests).toHaveLength(0);
  });

  it('[F8-04] tells listeners when the printer drops, and refuses writes until it is back', async () => {
    const bt = fakeBluetooth(PT210);
    const printer = new WebBluetoothPrinter(bt.bluetooth);
    let drops = 0;
    printer.onDisconnect(() => drops++);
    await printer.connect();
    bt.device.gatt.disconnect();
    bt.device.dispatchEvent(new Event('gattserverdisconnected'));
    expect(drops).toBe(1);
    await expect(printer.write(new Uint8Array(1))).rejects.toThrow('Printer not connected');
  });

  it('[F8-01] Forget disconnects and lets Chrome forget the device', async () => {
    const bt = fakeBluetooth(PT210);
    const printer = new WebBluetoothPrinter(bt.bluetooth);
    await printer.connect();
    await printer.forget();
    expect(printer.isConnected()).toBe(false);
    expect(bt.device.forgot).toBe(true);
  });

  it('[F8-03] without navigator.bluetooth it is unsupported', () => {
    expect(new WebBluetoothPrinter(undefined).supported).toBe(false);
  });
});
