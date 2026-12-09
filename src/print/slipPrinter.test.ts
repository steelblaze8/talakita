import { describe, expect, it } from 'vitest';
import { createOrder } from '../domain/order.ts';
import type { PrinterInfo } from './adapter.ts';
import { FakePrinter } from './fakePrinter.ts';
import type { MonoBitmap } from './logo.ts';
import { SlipPrinter, type SlipSource } from './printJobs.ts';
import { emptyBook, type PrintBook, type PrintBookStore } from './printQueue.ts';
import { PrinterService, type PrinterMemory } from './printerService.ts';

const PT210: PrinterInfo = { id: 'fake-pt210', name: 'PT-210' };
const NAME = "Grumpy's All Day Breakfast";

function memory(initial: PrinterInfo | null = null): PrinterMemory {
  let value = initial;
  return { load: () => value, save: (p) => void (value = p), clear: () => void (value = null) };
}

function bookStore(): PrintBookStore & { book: () => PrintBook } {
  let book = emptyBook();
  const listeners = new Set<() => void>();
  return {
    book: () => book,
    load: () => book,
    save: (b) => {
      book = b;
      for (const l of listeners) l();
    },
    subscribe: (l) => (listeners.add(l), () => listeners.delete(l)),
  };
}

let n = 0;
function sale(product: string, extra: Partial<SlipSource> = {}): SlipSource {
  const { order, items } = createOrder(
    { deviceId: 'd', staffName: 'A', lines: [{ productName: product, unitPriceCentavos: 10_000, qty: 1, discountType: 'none' }] },
    { now: '2026-12-09T02:00:00.000Z', newId: () => `id-${++n}` },
  );
  return { order, items, businessName: NAME, ...extra };
}

/** A ticking clock, so every event has its own time. */
function clock() {
  let t = Date.UTC(2026, 11, 9, 2);
  return () => new Date((t += 1000)).toISOString();
}

function setup(opts: { remembered?: boolean; sources?: SlipSource[] } = {}) {
  const printer = new FakePrinter();
  printer.silentReconnect = true;
  const service = new PrinterService(printer, memory(opts.remembered === false ? null : PT210));
  const store = bookStore();
  const db = new Map((opts.sources ?? []).map((s) => [s.order.id, s]));
  const load = async (ids: readonly string[]) =>
    ids.map((id) => db.get(id)).filter((s): s is SlipSource => !!s && !s.order.voided);
  const slips = new SlipPrinter(service, store, load, clock());
  return { printer, service, store, slips, db };
}

const waitingIds = (store: { book: () => PrintBook }) => store.book().waiting.map((w) => w.orderId);

describe('the print queue: never block, never lose (specs/v4 F8-09..12)', () => {
  it('[F8-10] Always with the printer off queues the slip; reconnecting prints the queue in order', async () => {
    const a = sale('Beef Tapa');
    const b = sale('Longganisa');
    const { printer, service, store, slips } = setup({ sources: [a, b] });
    const stop = slips.watch();
    expect(await slips.printOrders([a.order.id], { tap: false })).toBe(0);
    expect(await slips.printOrders([b.order.id], { tap: false })).toBe(0);
    expect(waitingIds(store)).toEqual([a.order.id, b.order.id]);
    expect(printer.written).toHaveLength(0);

    await service.reconnect();
    await expect.poll(() => waitingIds(store)).toEqual([]);
    expect(printer.written).toHaveLength(2);
    expect(printer.text().indexOf('Beef Tapa')).toBeLessThan(printer.text().indexOf('Longganisa'));
    stop();
  });

  it('[F8-10] a failed print queues the slips that did not go out; Print waiting slips sends them', async () => {
    const [a, b] = [sale('Lomi'), sale('Pancit')];
    const { printer, service, store, slips } = setup({ sources: [a, b] });
    await service.reconnect();
    printer.failNextWrite = 'out of paper';
    expect(await slips.printOrders([a.order.id, b.order.id], { tap: true })).toBe(0);
    expect(waitingIds(store)).toEqual([a.order.id, b.order.id]);

    expect(await slips.printWaiting({ tap: true })).toBe(2);
    expect(waitingIds(store)).toEqual([]);
    expect(store.book().printed[a.order.id]?.printCount).toBe(1);
  });

  it('[F8-10] closing Chrome\'s chooser after a tap queues nothing', async () => {
    const a = sale('Tapsilog');
    const { printer, store, slips } = setup({ remembered: false, sources: [a] });
    printer.available = null;
    expect(await slips.printOrders([a.order.id], { tap: true })).toBe(0);
    expect(waitingIds(store)).toEqual([]);
  });

  it('[F8-10] Print waiting slips does nothing when the printer can\'t connect', async () => {
    const a = sale('Tapsilog');
    const { printer, store, slips } = setup({ sources: [a] });
    await slips.printOrders([a.order.id], { tap: false });
    printer.silentReconnect = false;
    printer.available = null;
    expect(await slips.printWaiting({ tap: true })).toBe(0);
    expect(await slips.printWaiting({ tap: false })).toBe(0);
    expect(waitingIds(store)).toEqual([a.order.id]);
  });

  it('[F8-10] a slip can be taken off the queue', async () => {
    const [a, b] = [sale('Lomi'), sale('Pancit')];
    const { store, slips } = setup({ sources: [a, b] });
    await slips.printOrders([a.order.id, b.order.id], { tap: false });
    slips.remove([a.order.id]);
    expect(waitingIds(store)).toEqual([b.order.id]);
    const before = store.book();
    slips.remove(['nope']);
    expect(store.book()).toBe(before);
  });

  it('[F8-12] a voided order leaves the queue and never prints', async () => {
    const [a, b] = [sale('Lomi'), sale('Pancit')];
    const { printer, service, store, slips, db } = setup({ sources: [a, b] });
    await slips.printOrders([a.order.id, b.order.id], { tap: false });
    // Voided on another phone: it reaches this one by sync, still queued here.
    db.set(a.order.id, { ...a, order: { ...a.order, voided: true } });
    await service.reconnect();
    expect(await slips.printWaiting({ tap: false })).toBe(1);
    expect(waitingIds(store)).toEqual([]);
    expect(printer.text()).not.toContain('Lomi');
  });

  it('[F8-11] each send is recorded; a reprint counts again and prints the same slip', async () => {
    const a = sale('Beef Tapa');
    const { printer, service, store, slips } = setup({ sources: [a] });
    await service.reconnect();
    expect(await slips.printOrders([a.order.id], { tap: true })).toBe(1);
    expect(await slips.printOrders([a.order.id], { tap: true })).toBe(1);
    expect(store.book().printed[a.order.id]?.printCount).toBe(2);
    const [first, second] = printer.written;
    expect(second).toEqual(first);
  });

  it('[F8-10] a slip already printed from the queue during a tap is not printed twice', async () => {
    const a = sale('Beef Tapa');
    const { printer, store, slips } = setup({ sources: [a] });
    const stop = slips.watch();
    await slips.printOrders([a.order.id], { tap: false });
    // The tap reconnects; the queue prints the slip first.
    expect(await slips.printOrders([a.order.id], { tap: true })).toBe(0);
    await expect.poll(() => printer.written.length).toBe(1);
    expect(store.book().printed[a.order.id]?.printCount).toBe(1);
    stop();
  });

  it('[F8-09] printing waits for nothing: Always while disconnected resolves at once without the chooser', async () => {
    const a = sale('Beef Tapa');
    const { printer, slips } = setup({ sources: [a] });
    expect(await slips.printOrders([a.order.id], { tap: false })).toBe(0);
    expect(printer.chooserCalls).toEqual([]);
  });

  it('[F8-20] a business logo prints as a picture in place of the name', async () => {
    const logo: MonoBitmap = { width: 8, height: 2, data: Uint8Array.from([0xff, 0x81]) };
    const [withLogo, plain] = [sale('Beef Tapa', { logo }), sale('Lomi')];
    const { printer, service, slips } = setup({ sources: [withLogo, plain] });
    await service.reconnect();
    await slips.printOrders([withLogo.order.id, plain.order.id], { tap: true });
    const [first, second] = printer.written.map((b) => String.fromCharCode(...b));
    expect(first).toContain('\x1dv0');
    expect(first).not.toContain(NAME);
    expect(first).toContain('ORDER SLIP');
    expect(second).not.toContain('\x1dv0');
    expect(second).toContain(NAME);
  });
});
