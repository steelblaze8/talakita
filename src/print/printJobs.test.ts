import { describe, expect, it } from 'vitest';
import { createOrder } from '../domain/order.ts';
import { payGroup } from '../domain/payment.ts';
import type { PrinterInfo } from './adapter.ts';
import { AUTO_PRINT_KEY, parseAutoPrint } from './autoPrint.ts';
import { FakePrinter } from './fakePrinter.ts';
import { readyToPrint, printSlips, type SlipSource } from './printJobs.ts';
import { PrinterService, type PrinterMemory } from './printerService.ts';

const NOW = '2026-12-05T02:00:00.000Z';
const PT210: PrinterInfo = { id: 'fake-pt210', name: 'PT-210' };

function memory(initial: PrinterInfo | null = null): PrinterMemory {
  let value = initial;
  return { load: () => value, save: (p) => void (value = p), clear: () => void (value = null) };
}

let n = 0;
function sale(opts: { payLater?: boolean; product?: string } = {}) {
  const { order, items } = createOrder(
    {
      deviceId: 'd',
      staffName: 'A',
      lines: [{ productName: opts.product ?? 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' }],
      ...(opts.payLater ? { payLater: true, customerLabel: 'Ate Joy' } : {}),
    },
    { now: NOW, newId: () => `id-${++n}` },
  );
  return { order, items, businessName: "Grumpy's All Day Breakfast" } satisfies SlipSource;
}

const count = (text: string, needle: string) => text.split(needle).length - 1;

describe('Print after saving an order: Off / Ask / Always (specs/v4 F8-05)', () => {
  it('[F8-05] Off is the default; only "ask" and "always" are read back', () => {
    expect(AUTO_PRINT_KEY).toBe('talakita.autoPrint');
    expect(parseAutoPrint(null)).toBe('off');
    expect(parseAutoPrint('ask')).toBe('ask');
    expect(parseAutoPrint('always')).toBe('always');
    expect(parseAutoPrint('sometimes')).toBe('off');
  });
});

describe('printing slips (specs/v4 F8-04, F8-06, F8-08)', () => {
  it('[F8-06] a slip is laid out, encoded and sent', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    expect(await printSlips(service, [sale()])).toBe(1);
    expect(printer.text()).toContain("Grumpy's All Day Breakfast");
    expect(printer.text()).toContain('1 x Beef Tapa');
  });

  it('[F8-08] Pay all prints one slip per order, in order, none of them UNPAID', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    const [a, b] = [sale({ payLater: true, product: 'Lomi' }), sale({ payLater: true, product: 'Pancit' })];
    const paid = payGroup([a.order, b.order], { cash: 50_000, now: NOW, newId: () => 'grp' });
    const sources = paid.orders.map((order, i) => ({ ...[a, b][i]!, order, group: paid.groups[0] }));
    expect(await printSlips(service, sources)).toBe(2);
    const text = printer.text();
    expect(count(text, 'ORDER SLIP')).toBe(2);
    expect(text.indexOf('Lomi')).toBeLessThan(text.indexOf('Pancit'));
    expect(text).not.toContain('UNPAID');
    expect(text).toContain('Paid together with 1 other order');
  });

  it('[F8-04] stops at the first failed slip and says how many went out', async () => {
    const printer = new FakePrinter();
    const service = new PrinterService(printer, memory());
    await service.connect();
    let calls = 0;
    const original = printer.write.bind(printer);
    printer.write = async (bytes) => {
      if (++calls === 2) throw new Error('out of paper');
      return original(bytes);
    };
    expect(await printSlips(service, [sale(), sale(), sale()])).toBe(1);
    expect(service.getState()).toMatchObject({ status: 'error', error: 'Printing failed: out of paper' });
  });

  it('[F8-02][F8-04] a tap on Print connects first: the chooser if none, Reconnect if remembered', async () => {
    const fresh = new FakePrinter();
    const none = new PrinterService(fresh, memory());
    expect(await readyToPrint(none)).toBe(true);
    expect(fresh.chooserCalls).toEqual([undefined]);

    const later = new FakePrinter();
    const remembered = new PrinterService(later, memory(PT210));
    expect(await readyToPrint(remembered)).toBe(true);
    expect(later.chooserCalls).toEqual([{ name: 'PT-210' }]);

    const closed = new FakePrinter();
    closed.available = null;
    expect(await readyToPrint(new PrinterService(closed, memory()))).toBe(false);
    expect(await readyToPrint(new PrinterService(new FakePrinter({ supported: false }), memory()))).toBe(false);
  });
});
