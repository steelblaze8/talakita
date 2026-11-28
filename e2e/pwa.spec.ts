import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { MENU, gotoTab, onboard, quickSale } from './support.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

test('offline: record sales without internet; data persists after reload', async ({ page, context, browserName }) => {
  await onboard(page, { products: MENU });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // now controlled by the service worker

  await context.setOffline(true);
  await quickSale(page, ['Pancit']);
  await quickSale(page, ['Iced tea', 'Iced tea']);
  await gotoTab(page, 'Reports');
  await expect(page.getByTestId('net-sales')).toHaveText('₱190.00');

  if (browserName === 'chromium') {
    // Full offline reload: the app shell comes from the service worker cache.
    await page.reload(); // still on #/reports
    await expect(page.getByTestId('net-sales')).toHaveText('₱190.00');
    await gotoTab(page, 'Order');
    await expect(page.getByRole('heading', { level: 1, name: "Aling Nena's Carinderia" })).toBeVisible();
    await gotoTab(page, 'History');
    await expect(page.getByRole('region', { name: /^\d{4}-/ }).first().getByRole('listitem')).toHaveCount(2);
  }

  // Back online, after a reload, nothing was lost.
  await context.setOffline(false);
  await page.reload();
  await gotoTab(page, 'Reports');
  await expect(page.getByTestId('net-sales')).toHaveText('₱190.00');
});

test.describe('settings: app section', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page);
    await gotoTab(page, 'Settings');
  });

  test('shows the version and checks for updates', async ({ page, browserName }) => {
    await expect(page.getByTestId('app-version')).toHaveText(pkg.version);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.getByRole('button', { name: 'Check for update' }).click();
    const status = page.getByRole('region', { name: 'App version' }).getByRole('status');
    if (browserName === 'chromium') await expect(status).toHaveText('You have the latest version.');
    else await expect(status).toBeVisible();
  });

  test('install help fits the phone', async ({ page, browserName }) => {
    const install = page.getByRole('region', { name: 'Install' });
    if (browserName === 'webkit') {
      await expect(install).toContainText('Add to Home Screen');
      await expect(install).toContainText('Safari may delete data');
    } else {
      await expect(install).toContainText(/Install TalaKita|Install app/);
    }
    await expect(page.getByTestId('storage-state')).not.toBeEmpty();
  });
});

test('manifest icons and start URL are served', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await request.get(href!)).json()) as {
    start_url: string;
    scope: string;
    icons: { src: string; sizes: string }[];
  };
  expect(manifest.start_url).toBe('/');
  expect(manifest.scope).toBe('/');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src);
    expect(res.ok(), icon.src).toBe(true);
  }
  expect((await request.get('icons/apple-touch-icon.png')).ok()).toBe(true);
});
