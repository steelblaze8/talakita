/** Printing slips (specs/v4 F8-04..08) against a pretend PT-210 (F8-18). */
import { expect, test } from '../../fixtures/index.ts';

const count = (text: string, needle: string) => text.split(needle).length - 1;

test.describe('printing order slips', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName === 'webkit', 'Web Bluetooth is Chrome on Android only');
  });

  test('[F8-06][F8-04] a slip from History has Print; with no printer yet it connects, then prints', { tag: '@regression' }, async ({ fakePrinter, withOrders, app }) => {
    await fakePrinter.install();
    await withOrders(1);
    await app.history.open();
    await app.history.openOrderAt(0);
    const print = app.slip.print;
    await expect(print.button).toHaveText('Connect printer');
    await print.tap();
    await expect(print.sent).toHaveText('Slip sent to the printer.');
    await expect(print.button).toHaveText('Print slip');
    const printed = await fakePrinter.printed();
    expect(printed).toContain('ORDER SLIP');
    expect(printed).toContain('1 x Pancit');
    expect(printed).not.toContain('REPRINT');
  });

  test('[F8-11][F8-18] a second print is counted and prints exactly the same slip', { tag: '@regression' }, async ({ fakePrinter, withOrders, app }) => {
    await fakePrinter.install();
    await withOrders(1);
    await app.history.open();
    await app.history.openOrderAt(0);
    const print = app.slip.print;
    await expect(print.record).toBeHidden();
    await print.tap();
    await expect(print.record).toHaveText(/^Printed once · last \d{1,2}:\d{2}\s?[AP]M$/i);
    await print.tap();
    await expect(print.record).toHaveText(/^Printed 2 times · last /);
    const printed = await fakePrinter.printed();
    const half = printed.length / 2;
    expect(printed.slice(0, half)).toBe(printed.slice(half));
    expect(printed).not.toContain('REPRINT');
  });

  test('[F8-06][F8-02] an unpaid slip from Unpaid prints UNPAID; after reopening, the button says Reconnect printer', { tag: '@regression' }, async ({ fakePrinter, seedApp, app, page }) => {
    await fakePrinter.install();
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }], payLater: true, customer: 'Ate Joy' }] });
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await page.reload();
    await app.unpaid.open();
    await app.unpaid.openOrder('Ate Joy');
    await expect(app.slip.print.button).toHaveText('Reconnect printer');
    await app.slip.print.tap();
    await expect(app.slip.print.sent).toBeVisible();
    const printed = await fakePrinter.printed();
    expect(printed).toContain('Customer: Ate Joy');
    expect(printed).toContain(' UNPAID ');
  });

  test('[F8-05] Off is the default: saving shows no Print slip button and prints nothing', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await expect(app.printerSettings.autoPrintOption('Off')).toBeChecked();
    await app.printerSettings.connect();
    await app.recordSale(['Pancit']);
    await expect(app.order.savedNote).toBeVisible();
    await expect(app.order.savedPrint.root).toBeHidden();
    expect(await fakePrinter.printed()).toBe('');
  });

  test('[F8-05] Ask: the save confirmation has a large Print slip button', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Ask');
    await app.recordSale(['Pancit', 'Iced tea']);
    expect(await fakePrinter.printed()).toBe('');
    await expect(app.order.savedPrint.button).toHaveText('Print slip');
    await app.order.savedPrint.tap();
    await expect(app.order.savedPrint.sent).toBeVisible();
    const printed = await fakePrinter.printed();
    expect(printed).toContain('1 x Pancit');
    expect(printed).toContain('1 x Iced tea');
  });

  test('[F8-05] Always: the slip prints by itself after saving', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await app.recordSale(['Lomi']);
    await expect.poll(() => fakePrinter.printed()).toContain('1 x Lomi');
    await expect(app.order.savedPrint.root).toBeHidden();
  });

  test('[F8-08] Ask: after Mark paid the updated slip is offered, without UNPAID', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }], payLater: true, customer: 'Ate Joy' }] });
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Ask');
    await app.unpaid.open();
    await app.unpaid.openOrder('Ate Joy');
    await app.slip.markPaid('₱200');
    await expect(app.slip.paidPrintOffer.button).toHaveText('Print updated slip');
    await app.slip.paidPrintOffer.tap();
    await expect(app.slip.paidPrintOffer.sent).toBeVisible();
    const printed = await fakePrinter.printed();
    expect(printed).toContain('Customer: Ate Joy');
    expect(printed).not.toContain('UNPAID');
    expect(printed).not.toContain('PAID');
    expect(printed).toMatch(/Cash +P200\.00/);
  });

  test('[F8-08] Always: Pay all prints one slip per order', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp({
      orders: (p) => [
        { lines: [{ product: p('Pancit') }], payLater: true, customer: 'Ate Joy' },
        { lines: [{ product: p('Iced tea') }], payLater: true, customer: 'Ate Joy' },
      ],
    });
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await app.unpaid.open();
    await app.unpaid.payAll('Ate Joy');
    await app.slip.paymentSheet.done();
    await expect.poll(async () => count(await fakePrinter.printed(), 'ORDER SLIP')).toBe(2);
    const printed = await fakePrinter.printed();
    expect(printed).toContain('Paid together with 1 other order');
    expect(printed).not.toContain('UNPAID');
  });

  test('[F8-08] Ask: Pay all offers the slips, one per order', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp({
      orders: (p) => [
        { lines: [{ product: p('Pancit') }], payLater: true, customer: 'Ate Joy' },
        { lines: [{ product: p('Lomi') }], payLater: true, customer: 'Ate Joy' },
      ],
    });
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Ask');
    await app.unpaid.open();
    await app.unpaid.payAll('Ate Joy');
    await app.slip.paymentSheet.done();
    await expect(app.unpaid.printOfferButton.button).toHaveText('Print 2 slips');
    await app.unpaid.printOfferButton.tap();
    await expect(app.unpaid.printOfferButton.sent).toHaveText('2 slips sent to the printer.');
    expect(count(await fakePrinter.printed(), 'ORDER SLIP')).toBe(2);
  });
});

test.describe('printing on iPhone', () => {
  test('[F8-03] slips have no Print button', { tag: '@regression' }, async ({ browserName, withOrders, app }) => {
    test.skip(browserName !== 'webkit', 'iPhone (Safari) has no Web Bluetooth');
    await withOrders(1);
    await app.history.open();
    await app.history.openOrderAt(0);
    await expect(app.slip.slip).toBeVisible();
    await expect(app.slip.print.root).toHaveCount(0);
  });
});
