/** The installable app: manifest, icons, CSP, crash screen, version and install help. */
import { readFileSync } from 'node:fs';
import { expect, test } from '../../fixtures/index.ts';

const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };

type Browser = 'chromium' | 'firefox' | 'webkit';

/** What each phone's browser shows (iPhones have no install prompt; WebKit's update check text varies). */
const UPDATE_STATUS: Record<Browser, string | RegExp> = { chromium: 'You have the latest version.', webkit: /\S/, firefox: /\S/ };
const INSTALL_HELP: Record<Browser, (string | RegExp)[]> = {
  chromium: [/Install TalaKita|Install app/],
  webkit: ['Add to Home Screen', 'Safari may delete data'],
  firefox: [/\S/],
};

interface Manifest {
  short_name: string;
  display: string;
  start_url: string;
  scope: string;
  icons: { src: string; sizes: string }[];
}

test.describe('app shell', () => {
  test('serves a web app manifest with icons and start URL', { tag: '@regression' }, async ({ app, request }) => {
    await app.shell.open();
    const res = await request.get(await app.shell.manifestUrl());
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as Manifest;
    expect(manifest.short_name).toBe('TalaKita');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    expect((await request.get('icons/apple-touch-icon.png')).ok()).toBe(true);
  });

  test('ships a Content-Security-Policy that breaks nothing', { tag: '@regression' }, async ({ app, page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    await app.shell.open();
    expect(await app.shell.contentSecurityPolicy()).toContain("script-src 'self'");
    await expect(app.nav.tab('Order')).toBeVisible(); // first launch went straight to the order screen (specs/v4 F7-01)
    expect(violations).toEqual([]);
  });

  test('a storage failure shows an explanation instead of a blank screen', { tag: '@regression' }, async ({ app, page }) => {
    await app.shell.blockStorage();
    await app.shell.open();
    await expect(app.shell.crashHeading).toBeVisible();
    await expect(app.shell.storageCrashText).toBeVisible();
    await expect(app.shell.reloadButton).toBeVisible();
    await expect(page).toHaveNoBannedWords();
  });
});

test.describe('settings: app section', () => {
  test.beforeEach(async ({ seedApp }) => {
    await seedApp({ menu: [] });
  });

  test('shows the version and checks for updates', { tag: '@regression' }, async ({ app, browserName }) => {
    await app.settings.open();
    await expect(app.settings.appVersion).toHaveText(pkg.version);
    await app.shell.waitForServiceWorker();
    await app.settings.checkForUpdate();
    await expect(app.settings.updateStatus).toHaveText(UPDATE_STATUS[browserName]);
  });

  test('install help fits the phone', { tag: '@regression' }, async ({ app, browserName }) => {
    await app.settings.open();
    for (const text of INSTALL_HELP[browserName]) await expect(app.settings.install).toContainText(text);
    await expect(app.settings.storageState).not.toBeEmpty();
  });
});
