import { expect, test } from '@playwright/test';
import { expectNoBannedWords } from './support.ts';

test.describe('app shell smoke', () => {
  test('first load shows the brand and setup step 1', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'TalaKita' })).toBeVisible();
    await expect(page.getByText('Sales Tracker')).toBeVisible();
    await expect(page.getByText('Step 1 of 6')).toBeVisible();
    await expectNoBannedWords(page);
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

  test('ships a Content-Security-Policy and breaks nothing under it', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    await page.goto('./');
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("script-src 'self'");
    await expect(page.getByText('Step 1 of 6')).toBeVisible();
    expect(violations).toEqual([]);
  });

  test('explains a storage failure instead of a blank screen', async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Storage blocked for test', 'SecurityError');
      };
    });
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    await expect(page.getByText('can’t open its storage on this phone')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expectNoBannedWords(page);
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
