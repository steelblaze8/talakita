/**
 * Both real menus on a fresh phone with no download or import (specs/v4
 * F2-03, F7-05; v4.2): seeded when setup finishes, and after a restore.
 * These test the setup flow, so they click through it.
 */
import { expect, test } from '../../fixtures/index.ts';
import { fromTemplate } from '../../data/builders.ts';
import { STALL_SEED } from '../../data/templates.ts';

test.describe('menus on a fresh phone', () => {
  test('[F2-03][F7-05] after setup both menus are there: no download, no import, no Check price', { tag: '@smoke' }, async ({ app, page }) => {
    await app.onboarding.complete();
    await expect(app.order.business.active).toHaveText("Grumpy's");
    await expect(app.order.productTile('Beef Tapa')).toContainText('₱109.00');
    await app.order.business.switchTo('Food Stall');
    await expect(app.order.productTile('Piña Colada')).toContainText('₱130.00');
    await expect(app.order.productTile('Cheese & Beef Quesadilla')).toContainText('₱150.00');

    await page.reload();
    await expect(app.order.productTile('Piña Colada')).toBeVisible();
    await app.products.open();
    await expect(app.products.pricesToCheck).toHaveCount(0);
  });

  test('[F2-03] restoring an older phone’s backup during setup adds Grumpy’s menu and keeps each stall product once', { tag: '@regression' }, async ({ phoneA: oldPhone, phoneB: newPhone, seedOn }) => {
    // The older phone has the stall menu from the interim seed, under its own product ids.
    await seedOn(oldPhone, { products: fromTemplate(STALL_SEED) });
    const file = await oldPhone.settings.backUp(oldPhone.browserName);

    await newPhone.onboarding.open();
    await newPhone.onboarding.restoreFrom(file);
    await expect(newPhone.order.heading).toHaveText("Aling Nena's Carinderia");
    await newPhone.products.open();
    await expect(newPhone.products.productRow('Piña Colada')).toHaveCount(1);
    await expect(newPhone.products.productRow('Beef Tapa')).toHaveCount(1);
  });
});
