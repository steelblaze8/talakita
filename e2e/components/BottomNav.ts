import type { Locator, Page } from '@playwright/test';

export type Tab = 'Order' | 'Unpaid' | 'History' | 'Reports' | 'Products' | 'Settings';

/** The bottom navigation bar shown on every screen after setup. */
export class BottomNav {
  readonly page: Page;
  readonly root: Locator;
  /** The number of unpaid orders on the Unpaid tab (specs/v4 F4-01); hidden at 0. */
  readonly unpaidBadge: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('navigation', { name: 'Main' });
    this.unpaidBadge = this.root.getByTestId('unpaid-badge');
  }

  tab(name: Tab): Locator {
    return this.root.getByRole('link', { name, exact: true });
  }

  /** The drawing above a tab's label (specs/v4 F14-05). */
  icon(name: Tab): Locator {
    return this.tab(name).getByTestId('nav-icon');
  }

  /** Taps a tab. Screens other than Order are titled after their tab; wait for that title. */
  async open(name: Tab): Promise<void> {
    await this.tab(name).click();
    if (name !== 'Order') await this.page.getByRole('heading', { level: 1, name }).waitFor();
  }
}
