/** The print queue and the slip logo (specs/v4 F8-09..12, F8-20) against a pretend PT-210 (F8-18). */
import { aLogoPng } from '../../data/logoPng.ts';
import { expect, test } from '../../fixtures/index.ts';

const RASTER = '\x1dv0'; // GS v 0: a printed picture

test.describe('waiting slips and the slip logo', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName === 'webkit', 'Web Bluetooth is Chrome on Android only');
  });

  test('[F8-10][F8-18] Always with the printer off: the slip waits, then prints when the printer reconnects', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await fakePrinter.set({ powerOff: true });
    await app.recordSale(['Pancit']);
    await app.recordSale(['Lomi']);
    await expect(app.waitingSlips.count).toHaveText('2 slips waiting');
    expect(await fakePrinter.printed()).toBe('');

    await app.printerSettings.open();
    await app.printerSettings.reconnect();
    await expect(app.waitingSlips.root).toBeHidden();
    await expect.poll(() => fakePrinter.printed()).toContain('1 x Lomi');
    const printed = await fakePrinter.printed();
    expect(printed.indexOf('1 x Pancit')).toBeLessThan(printed.indexOf('1 x Lomi'));
  });

  test('[F8-10] Print waiting slips sends the queue; a slip can be taken off it', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await fakePrinter.set({ powerOff: true });
    await app.recordSale(['Pancit']);
    await app.recordSale(['Lomi']);
    await app.waitingSlips.show();
    await expect(app.waitingSlips.rows).toHaveCount(2);
    await app.waitingSlips.removeFirst();
    await expect(app.waitingSlips.rows).toHaveCount(1);
    await expect(app.waitingSlips.count).toHaveText('1 slip waiting');

    await app.waitingSlips.printFromList();
    await expect(app.waitingSlips.root).toBeHidden();
    const printed = await fakePrinter.printed();
    expect(printed).toContain('1 x Lomi');
    expect(printed).not.toContain('Pancit');
  });

  test('[F8-12] voiding a waiting order takes it off the queue', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await fakePrinter.set({ powerOff: true });
    await app.recordSale(['Pancit']);
    await expect(app.waitingSlips.count).toHaveText('1 slip waiting');
    await app.history.open();
    await app.history.openOrderAt(0);
    await expect(app.slip.print.record).toHaveText('Waiting for the printer');
    await app.slip.voidOrder('Wrong item');
    await expect(app.waitingSlips.root).toBeHidden();
  });

  test('[F8-09][F8-18] a printer that never answers doesn\'t hold up saving', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await fakePrinter.set({ hangWrites: true });
    await app.recordSale(['Pancit']);
    await app.recordSale(['Lomi']);
    await app.history.open();
    await expect(app.history.latestOrders).toHaveCount(2);
  });

  test('[F8-20] a business logo prints at the top of its slips in place of the name (the other business keeps its name)', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.addLogo('Food Stall', aLogoPng());
    await expect(app.printerSettings.logoPreview('Food Stall')).toBeVisible();
    await expect(app.printerSettings.logoPreview("Grumpy's")).toHaveCount(0);
    await app.printerSettings.connect();
    await app.printerSettings.setAutoPrint('Always');
    await app.recordSale(['Pancit']);
    await expect.poll(() => fakePrinter.printed()).toContain('1 x Pancit');
    const printed = await fakePrinter.printed();
    expect(printed).toContain(RASTER);
    expect(printed.indexOf(RASTER)).toBeLessThan(printed.indexOf('ORDER SLIP'));
    expect(printed).not.toContain("Grumpy's Food Stall");
  });

  test('[F8-20] removing the logo brings the name back', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.addLogo('Food Stall', aLogoPng());
    await app.printerSettings.removeLogo('Food Stall');
    await expect(app.printerSettings.logoPreview('Food Stall')).toHaveCount(0);
    await app.printerSettings.connect();
    await app.recordSale(['Pancit'], { stayOnSlip: true });
    await app.slip.print.tap();
    await expect(app.slip.print.sent).toBeVisible();
    const printed = await fakePrinter.printed();
    expect(printed).toContain("Grumpy's Food Stall");
    expect(printed).not.toContain(RASTER);
  });
});
