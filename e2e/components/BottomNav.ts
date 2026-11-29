import type { Locator, Page } from '@playwright/test';

export type Tab = 'Order' | 'History' | 'Reports' | 'Products' | 'Settings';

/** The bottom navigation bar shown on every screen after setup. */
export class BottomNav {
  readonly page: Page;
  readonly root: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('navigation', { name: 'Main' });
  }

  tab(name: Tab): Locator {
    return this.root.getByRole('link', { name, exact: true });
  }

  /** Taps a tab. Screens other than Order are titled after their tab; wait for that title. */
  async open(name: Tab): Promise<void> {
    await this.tab(name).click();
    if (name !== 'Order') await this.page.getByRole('heading', { level: 1, name }).waitFor();
  }
}
