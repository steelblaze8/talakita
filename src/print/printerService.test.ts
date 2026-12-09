import { describe, expect, it } from 'vitest';
import type { PrinterInfo } from './adapter.ts';
import { FakePrinter } from './fakePrinter.ts';
import { PrinterService, localPrinterMemory, STORAGE_KEY, type PrinterMemory, type PrinterStatus } from './printerService.ts';

function memory(initial: PrinterInfo | null = null): PrinterMemory & { value: PrinterInfo | null } {
  const m = {
    value: initial,
    load: () => m.value,
    save: (p: PrinterInfo) => {
      m.value = p;
    },
    clear: () => {
      m.value = null;
    },
  };
  return m;
}

const PT210: PrinterInfo = { id: 'fake-pt210', name: 'PT-210' };

/** Every status the service passes through, in order. */
function track(service: PrinterService): PrinterStatus[] {
  const seen: PrinterStatus[] = [];
  service.subscribe(() => seen.push(service.getState().status));
  return seen;
}

describe('PrinterService: Settings → Printer (specs/v4 F8)', () => {
  it('[F8-01][F8-04] Connect printer opens the chooser, remembers the printer and shows it connected', async () => {
    const printer = new FakePrinter();
    const mem = memory();
    const service = new PrinterService(printer, mem);
    expect(service.getState()).toEqual({ status: 'none', printer: null });
    const seen = track(service);
    await service.connect();
    expect(seen).toEqual(['connecting', 'connected']);
    expect(service.getState()).toEqual({ status: 'connected', printer: PT210 });
    expect(mem.value).toEqual(PT210);
    expect(printer.chooserCalls).toEqual([undefined]);
  });

  it('[F8-01] closing the chooser changes nothing and is not an error', async () => {
    const printer = new FakePrinter();
    printer.available = null;
    const service = new PrinterService(printer, memory());
    await service.connect();
    expect(service.getState()).toEqual({ status: 'none', printer: null });
  });

  it('[F8-01][F8-04] Test print sends a slip; the status shows printing, then connected', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    const seen = track(service);
    expect(await service.testPrint(new Date('2026-12-05T02:00:00.000Z'))).toBe(true);
    expect(seen).toEqual(['printing', 'connected']);
    expect(printer.text()).toContain('TalaKita test print');
    expect(printer.text()).toContain('Printer: PT-210');
  });

  it('[F8-01] Forget printer disconnects, lets Chrome forget it and clears this phone’s memory', async () => {
    const printer = new FakePrinter();
    const mem = memory();
    const service = new PrinterService(printer, mem);
    await service.connect();
    await service.forget();
    expect(service.getState()).toEqual({ status: 'none', printer: null });
    expect(printer.forgotten).toBe(true);
    expect(mem.value).toBeNull();
  });

  it('[F8-02] on launch it reconnects silently to the remembered printer when Chrome allows it', async () => {
    const printer = new FakePrinter();
    printer.silentReconnect = true;
    const service = new PrinterService(printer, memory(PT210));
    expect(service.getState()).toEqual({ status: 'disconnected', printer: PT210 });
    await service.start();
    expect(service.getState()).toEqual({ status: 'connected', printer: PT210 });
    expect(printer.chooserCalls).toEqual([]);
  });

  it('[F8-02] without getDevices it stays "not connected"; Reconnect printer is one chooser tap for that printer only', async () => {
    const printer = new FakePrinter(); // the owner's Chrome 158: no silent reconnect (D73)
    const service = new PrinterService(printer, memory(PT210));
    await service.start();
    expect(service.getState().status).toBe('disconnected');
    await service.reconnect();
    expect(printer.chooserCalls).toEqual([{ name: 'PT-210' }]);
    expect(service.getState()).toEqual({ status: 'connected', printer: PT210 });
  });

  it('[F8-02] a printer switched off mid-session shows not connected; Reconnect works without the chooser', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    printer.powerOff();
    expect(service.getState()).toEqual({ status: 'disconnected', printer: PT210 });
    printer.silentReconnect = true; // the same device object, still held this session
    await service.reconnect();
    expect(service.getState().status).toBe('connected');
    expect(printer.chooserCalls).toHaveLength(1); // only the first Connect
  });

  it('[F8-03] without Web Bluetooth (iPhone) the status is unsupported and nothing connects', async () => {
    const printer = new FakePrinter({ supported: false });
    const service = new PrinterService(printer, memory(PT210));
    expect(service.getState()).toEqual({ status: 'unsupported', printer: null });
    await service.start();
    await service.connect();
    expect(service.getState().status).toBe('unsupported');
    expect(printer.chooserCalls).toEqual([]);
  });

  it('[F8-04] a failed write shows an error; the next successful print clears it', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    printer.failNextWrite = 'GATT operation failed';
    expect(await service.testPrint()).toBe(false);
    expect(service.getState()).toEqual({ status: 'error', printer: PT210, error: 'Printing failed: GATT operation failed' });
    expect(await service.testPrint()).toBe(true);
    expect(service.getState()).toEqual({ status: 'connected', printer: PT210 });
  });

  it('[F8-04] printing while not connected sends nothing and reports not connected', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory(PT210));
    expect(await service.testPrint()).toBe(false);
    expect(printer.written).toEqual([]);
    expect(service.getState().status).toBe('disconnected');
  });

  it('[F8-04] a connection error is shown and keeps the remembered printer', async () => {
    const printer = new FakePrinter();
    printer.connect = async () => {
      throw new Error('Bluetooth adapter not available.');
    };
    const service = new PrinterService(printer, memory(PT210));
    await service.reconnect();
    expect(service.getState()).toEqual({ status: 'error', printer: PT210, error: 'Couldn’t connect: Bluetooth adapter not available.' });
  });
});

describe('the remembered printer (specs/v4 F8-02, D75)', () => {
  function fakeStorage(): Storage {
    const data = new Map<string, string>();
    return {
      get length() {
        return data.size;
      },
      clear: () => data.clear(),
      getItem: (k) => data.get(k) ?? null,
      key: (i) => [...data.keys()][i] ?? null,
      removeItem: (k) => void data.delete(k),
      setItem: (k, v) => void data.set(k, v),
    };
  }

  it('[F8-02] is kept in this phone’s storage, and survives a broken value', () => {
    const storage = fakeStorage();
    const mem = localPrinterMemory(storage);
    expect(mem.load()).toBeNull();
    mem.save(PT210);
    expect(localPrinterMemory(storage).load()).toEqual(PT210);
    storage.setItem(STORAGE_KEY, '{not json');
    expect(mem.load()).toBeNull();
    storage.setItem(STORAGE_KEY, JSON.stringify({ id: 1 }));
    expect(mem.load()).toBeNull();
    mem.save(PT210);
    mem.clear();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });
});
