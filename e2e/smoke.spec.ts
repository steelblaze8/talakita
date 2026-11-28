import { expect, test } from '@playwright/test';

test.describe('scaffold smoke', () => {
  test('loads the app with name, category and today’s date', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'TalaKita' })).toBeVisible();
    await expect(page.getByText('Sales Tracker')).toBeVisible();
    await expect(page.getByTestId('today')).toContainText('Today:');
  });

  test('UI never contains banned words', async ({ page }) => {
    await page.goto('./');
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/\bPOS\b/);
    expect(text).not.toMatch(/receipt|resibo|invoice|cash register/i);
  });

  test('serves a web app manifest', async ({ page, request }) => {
    await page.goto('./');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    const manifest = await res.json();
    expect(manifest.short_name).toBe('TalaKita');
    expect(manifest.display).toBe('standalone');
  });

  test('works offline after first load', async ({ page, context, browserName }) => {
    // WebKit in Playwright doesn't reliably serve from the SW cache offline.
    test.skip(browserName === 'webkit', 'Offline SW check runs on Chromium');
    await page.goto('./');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload(); // ensure the page is controlled by the SW
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'TalaKita' })).toBeVisible();
  });
});
