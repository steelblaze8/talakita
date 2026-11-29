/** Offline-first (HANDOFF §2): the app works without internet once loaded. */
import { expect, test } from '../../fixtures/index.ts';

test.describe('offline', () => {
  test.beforeEach(async ({ seedApp, app }) => {
    await seedApp();
    await app.shell.waitForServiceWorker();
  });

  test('sales recorded offline are kept after going back online', { tag: '@smoke' }, async ({ app, context }) => {
    await context.setOffline(true);
    await app.recordSale(['Pancit']);
    await app.recordSale([{ category: 'Drinks', name: 'Iced tea' }, 'Iced tea']);
    await app.reports.open();
    await expect(app.reports.netSales).toHaveText('₱190.00');

    await context.setOffline(false);
    await app.page.reload();
    await app.reports.open();
    await expect(app.reports.netSales).toHaveText('₱190.00');
  });

  test('the app reloads offline from the service worker with its data', { tag: '@regression' }, async ({ app, context, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit in Playwright does not reliably serve from the service worker cache offline');
    await context.setOffline(true);
    await app.recordSale(['Pancit']);
    await app.recordSale([{ category: 'Drinks', name: 'Iced tea' }, 'Iced tea']);
    await app.reports.open();
    await app.page.reload(); // offline, still on #/reports
    await expect(app.reports.netSales).toHaveText('₱190.00');
    await app.order.open();
    await expect(app.order.heading).toHaveText("Aling Nena's Carinderia");
    await app.history.open();
    await expect(app.history.latestOrders).toHaveCount(2);
  });

  test('the app opens offline after the first load', { tag: '@regression' }, async ({ app, context, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit in Playwright does not reliably serve from the service worker cache offline');
    await context.setOffline(true);
    await app.page.reload();
    await expect(app.order.heading).toBeVisible();
  });
});
