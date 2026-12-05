import type { Locator, Page } from '@playwright/test';

/**
 * The document around the screens: head tags (manifest, CSP) and the crash
 * screen. Head tags have no accessible role, so they're found by their
 * standard `rel` / `http-equiv` attribute (not styling or layout).
 */
export class AppShellPage {
  readonly page: Page;
  readonly manifestLink: Locator;
  readonly cspMeta: Locator;
  readonly crashHeading: Locator;
  readonly storageCrashText: Locator;
  readonly reloadButton: Locator;
  /** "Step 1 of 5": the setup screens, gone since specs/v4 F7-01. */
  readonly setupStep: Locator;

  constructor(page: Page) {
    this.page = page;
    this.manifestLink = page.locator('link[rel="manifest"]');
    this.cspMeta = page.locator('meta[http-equiv="Content-Security-Policy"]');
    this.crashHeading = page.getByRole('heading', { name: 'Something went wrong' });
    this.storageCrashText = page.getByText('can’t open its storage on this phone');
    this.reloadButton = page.getByRole('button', { name: 'Reload' });
    this.setupStep = page.getByText(/^Step \d of \d$/);
  }

  async open(): Promise<void> {
    await this.page.goto('./');
  }

  async manifestUrl(): Promise<string> {
    const href = await this.manifestLink.getAttribute('href');
    if (!href) throw new Error('no manifest link');
    return href;
  }

  /** A <meta name=...> tag's content, e.g. meta('author'). */
  async meta(name: 'description' | 'author' | 'application-name' | 'apple-mobile-web-app-title'): Promise<string | null> {
    return this.page.locator(`meta[name="${name}"]`).getAttribute('content');
  }

  async contentSecurityPolicy(): Promise<string | null> {
    return this.cspMeta.getAttribute('content');
  }

  /** Waits until the page is controlled by the service worker (reloads once it's ready). */
  async waitForServiceWorker(): Promise<void> {
    await this.page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await this.page.reload();
  }

  /** Makes IndexedDB throw on open, like a blocked or private-mode phone. Call before open(). */
  async blockStorage(): Promise<void> {
    await this.page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Storage blocked for test', 'SecurityError');
      };
    });
  }
}
