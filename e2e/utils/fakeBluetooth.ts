/**
 * A pretend PT-210 behind navigator.bluetooth (specs/v4 F8-18), installed with
 * an init script so the app's real WebBluetoothPrinter runs against it. The
 * bytes it receives are kept on `window.__fakePrinter` for the fixture to read.
 */
import type { Page } from '@playwright/test';

export interface FakePrinterOptions {
  /** Chrome's getDevices(): off by default, like the owner's Chrome 158 (D73). */
  getDevices?: boolean;
  name?: string;
}

interface FakePrinterWindow {
  __fakePrinter: { bytes: number[]; writes: number; failWrites: boolean; hangWrites: boolean; cancelChooser: boolean; chooserCalls: number; powerOff: () => void };
}

export async function installFakeBluetooth(page: Page, opts: FakePrinterOptions = {}): Promise<void> {
  await page.addInitScript(({ getDevices, name }) => {
    const state = { bytes: [] as number[], writes: 0, failWrites: false, hangWrites: false, cancelChooser: false, chooserCalls: 0, powerOff: () => {} };
    (window as unknown as FakePrinterWindow).__fakePrinter = state;
    const characteristic = {
      uuid: '00002af1-0000-1000-8000-00805f9b34fb',
      properties: { broadcast: false, read: false, write: true, writeWithoutResponse: true, notify: false, indicate: false },
      async writeValueWithoutResponse(value: Uint8Array) {
        // A printer that takes the bytes but never answers (F8-09).
        if (state.hangWrites) await new Promise(() => {});
        if (state.failWrites || !gatt.connected) throw new DOMException('GATT operation failed for unknown reason.', 'NetworkError');
        state.writes += 1;
        state.bytes.push(...new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      },
      writeValueWithResponse(value: Uint8Array) {
        return this.writeValueWithoutResponse(value);
      },
    };
    const service = {
      uuid: '000018f0-0000-1000-8000-00805f9b34fb',
      isPrimary: true,
      getCharacteristics: async () => [characteristic],
      async getCharacteristic(uuid: number | string) {
        if (uuid !== 0x2af1) throw new DOMException('No characteristic', 'NotFoundError');
        return characteristic;
      },
    };
    const gatt = {
      connected: false,
      async connect() {
        gatt.connected = true;
        return gatt;
      },
      disconnect() {
        gatt.connected = false;
      },
      getPrimaryServices: async () => [service],
      async getPrimaryService(uuid: number | string) {
        if (uuid !== 0x18f0) throw new DOMException('No service', 'NotFoundError');
        return service;
      },
    };
    const device = Object.assign(new EventTarget(), { id: 'fake-pt210', name, gatt, forget: async () => {} });
    state.powerOff = () => {
      gatt.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    };
    const bluetooth = {
      getAvailability: async () => true,
      async requestDevice() {
        state.chooserCalls += 1;
        if (state.cancelChooser) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
        return device;
      },
      ...(getDevices ? { getDevices: async () => [device] } : {}),
    };
    Object.defineProperty(Navigator.prototype, 'bluetooth', { configurable: true, get: () => bluetooth });
  }, { getDevices: opts.getDevices ?? false, name: opts.name ?? 'PT-210' });
}

/** What the fake printer received, as text (ESC/POS commands included). */
export async function printedText(page: Page): Promise<string> {
  return page.evaluate(() => String.fromCharCode(...(window as unknown as FakePrinterWindow).__fakePrinter.bytes));
}

export async function setFakePrinter(page: Page, change: { failWrites?: boolean; hangWrites?: boolean; cancelChooser?: boolean; powerOff?: boolean }): Promise<void> {
  await page.evaluate((c) => {
    const p = (window as unknown as FakePrinterWindow).__fakePrinter;
    if (c.failWrites !== undefined) p.failWrites = c.failWrites;
    if (c.hangWrites !== undefined) p.hangWrites = c.hangWrites;
    if (c.cancelChooser !== undefined) p.cancelChooser = c.cancelChooser;
    if (c.powerOff) p.powerOff();
  }, change);
}

export async function chooserCalls(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as FakePrinterWindow).__fakePrinter.chooserCalls);
}
