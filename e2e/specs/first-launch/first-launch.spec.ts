/**
 * Simplification (specs/v4 F7): no setup screens, both menus on first launch,
 * one-time tips, no templates, CSV import in Settings, and multi-phone UI only
 * when there's more than one phone. The first-launch tests open a brand-new
 * phone, so they don't seed it.
 */
import { DEVICE_B } from '../../data/builders.ts';
import { expect, test } from '../../fixtures/index.ts';

test.describe('first launch', () => {
  test('[F7-01][F2-03][F7-05] a new phone opens straight on Grumpy’s with both menus and the default settings', { tag: '@smoke' }, async ({ app, page }) => {
    await app.shell.open();
    await expect(app.order.business.active).toHaveText("Grumpy's");
    await expect(app.order.productTile('Beef Tapa')).toContainText('₱109.00');
    await expect(app.shell.setupStep).toHaveCount(0); // no setup screens
    await app.order.business.switchTo('Food Stall');
    await expect(app.order.productTile('Piña Colada')).toContainText('₱130.00');

    await app.products.open();
    await expect(app.products.pricesToCheck).toHaveCount(0);

    await app.settings.open();
    await expect(app.settings.businessName).toHaveValue("Grumpy's");
    await expect(app.settings.staffName).toHaveValue('Main phone');
    await expect(app.settings.option(/Not sure yet/)).toBeChecked();
    await expect(app.settings.option(/Gross/)).toBeChecked();

    await page.reload();
    await app.order.open();
    await expect(app.order.productTile('Piña Colada')).toBeVisible();
  });

  test('[F7-06] two one-time tips; Got it hides each for good', { tag: '@regression' }, async ({ app, page }) => {
    await app.shell.open();
    await expect(app.order.tip('Switch businesses here')).toBeVisible();
    await expect(app.order.tip('Pay later orders appear in Unpaid')).toBeVisible();

    await app.order.dismissTip('Switch businesses here');
    await expect(app.order.tip('Switch businesses here')).toHaveCount(0);
    await page.reload();
    await expect(app.order.tip('Pay later orders appear in Unpaid')).toBeVisible();
    await expect(app.order.tip('Switch businesses here')).toHaveCount(0);

    await app.order.dismissTip('Pay later orders appear in Unpaid');
    await expect(app.order.tips).toHaveCount(0);
    await page.reload();
    await expect(app.order.productTile('Beef Tapa')).toBeVisible();
    await expect(app.order.tips).toHaveCount(0);
  });
});

test.describe('what is gone and what moved', () => {
  test('[F7-02][F7-03] no starter templates on Products; the CSV import is in Settings → Advanced; menu files stay on Products', { tag: '@regression' }, async ({ seededMenu: _menu, app }) => {
    await app.products.open();
    await expect(app.products.addFromTemplateButton).toHaveCount(0);
    await expect(app.products.shareMenuButton).toBeVisible();
    await app.settings.open();
    await expect(app.settings.csvImport.root).toBeVisible();
    await expect(app.settings.csvImport.root).toContainText('Import from CSV');
  });

  test('[F7-04] with one phone there’s no phone filter and no By phone table', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }] }] });
    await app.history.open();
    await expect(app.history.latestOrders).toHaveCount(1);
    await expect(app.history.phoneFilter).toHaveCount(0);
    await app.reports.open();
    await expect(app.reports.netSales).toHaveText('₱120.00');
    await expect(app.reports.byPhone).toHaveCount(0);
  });

  test('[F7-04] with orders from two phones the phone filter and By phone table appear', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({
      orders: (p) => [
        { lines: [{ product: p('Pancit') }] },
        { lines: [{ product: p('Lomi') }], deviceId: DEVICE_B, staffName: "Ben's phone" },
      ],
    });
    await app.history.open();
    await expect(app.history.phoneFilter).toBeVisible();
    await app.reports.open();
    await expect(app.reports.byPhone).toBeVisible();
  });
});
