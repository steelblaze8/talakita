/** Settings → Printer (specs/v4 F8-01..04) against a pretend PT-210 (F8-18). */
import { expect, test } from '../../fixtures/index.ts';
import { PRINTER_COPY } from '../../../src/copy.ts';
import { aLogoPng } from '../../data/logoPng.ts';

test.describe('Settings → Printer', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName === 'webkit', 'Web Bluetooth is Chrome on Android only; the iPhone test is below');
  });

  test('[F8-01][F8-04] connect, test print and forget the printer', { tag: '@regression' }, async ({ fakePrinter, seedApp, app, page }) => {
    await fakePrinter.install();
    await seedApp();
    const printer = app.printerSettings;
    await printer.open();
    await expect(printer.status).toHaveText('No printer yet');
    await expect(printer.testPrintButton).toBeHidden();

    await printer.connect();
    await expect(printer.status).toHaveText('PT-210: connected');

    await printer.testPrint();
    await expect(printer.testSent).toBeVisible();
    const printed = await fakePrinter.printed();
    expect(printed).toContain('TalaKita test print');
    expect(printed).toContain('Printer: PT-210');

    await printer.forget();
    await expect(printer.status).toHaveText('No printer yet');
    await expect(printer.connectButton).toBeVisible();
    await expect(printer.forgetButton).toBeHidden();
    await expect(page).toHaveNoBannedWords();
  });

  test('[F8-01] closing Chrome’s chooser changes nothing', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    await app.printerSettings.open();
    await fakePrinter.set({ cancelChooser: true });
    await app.printerSettings.connect();
    await expect(app.printerSettings.status).toHaveText('No printer yet');
    await expect(app.printerSettings.error).toBeHidden();
  });

  test('[F8-02] the printer is remembered; after reopening, Reconnect printer is one tap', { tag: '@regression' }, async ({ fakePrinter, seedApp, app, page }) => {
    await fakePrinter.install(); // no getDevices(), like the owner's Chrome
    await seedApp();
    const printer = app.printerSettings;
    await printer.open();
    await printer.connect();
    await expect(printer.status).toHaveText('PT-210: connected');

    await page.reload();
    await printer.open();
    await expect(printer.status).toHaveText('PT-210: not connected');
    await printer.reconnect();
    await expect(printer.status).toHaveText('PT-210: connected');
    expect(await fakePrinter.chooserCalls()).toBe(1); // the reload made a fresh page: one chooser for Reconnect
  });

  test('[F8-02] where Chrome has getDevices(), the printer reconnects by itself on launch', { tag: '@regression' }, async ({ fakePrinter, seedApp, app, page }) => {
    await fakePrinter.install({ getDevices: true });
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.connect();
    await page.reload();
    await app.printerSettings.open();
    await expect(app.printerSettings.status).toHaveText('PT-210: connected');
    expect(await fakePrinter.chooserCalls()).toBe(0);
  });

  test('[F8-04] a printer switched off shows not connected; a failed print shows the problem', { tag: '@regression' }, async ({ fakePrinter, seedApp, app }) => {
    await fakePrinter.install();
    await seedApp();
    const printer = app.printerSettings;
    await printer.open();
    await printer.connect();
    await fakePrinter.set({ failWrites: true });
    await printer.testPrint();
    await expect(printer.status).toHaveText('PT-210: problem');
    await expect(printer.error).toContainText('Printing failed');

    await fakePrinter.set({ failWrites: false, powerOff: true });
    await expect(printer.status).toHaveText('PT-210: not connected');
    await expect(printer.reconnectButton).toBeVisible();
    await expect(printer.testPrintButton).toBeHidden();
  });
});

test.describe('Settings → Printer on iPhone', () => {
  test('[F8-03] says printing needs Chrome on Android and shows no print buttons', { tag: '@regression' }, async ({ browserName, seedApp, app }) => {
    test.skip(browserName !== 'webkit', 'iPhone (Safari) has no Web Bluetooth');
    await seedApp();
    await app.printerSettings.open();
    const printer = app.printerSettings;
    await expect(printer.needsChrome).toHaveText(PRINTER_COPY.needsChrome);
    for (const button of [printer.connectButton, printer.reconnectButton, printer.testPrintButton, printer.forgetButton]) await expect(button).toBeHidden();
    await expect(printer.autoPrintOption('Off')).toBeHidden();
  });

  test('[F8-20] the slip logo can still be set on iPhone: it is saved with the business', { tag: '@regression' }, async ({ browserName, seedApp, app }) => {
    test.skip(browserName !== 'webkit', 'iPhone (Safari) has no Web Bluetooth');
    await seedApp();
    await app.printerSettings.open();
    await app.printerSettings.addLogo("Grumpy's", aLogoPng());
    await expect(app.printerSettings.logoPreview("Grumpy's")).toBeVisible();
  });
});
