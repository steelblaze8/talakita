/** Grumpy's | Food Stall at the top of the order screen, and its "Clear cart and switch?" sheet (specs/v4 F1). */
import type { Locator, Page } from '@playwright/test';

export class BusinessSwitcher {
  readonly root: Locator;
  /** Every business button, in switcher order. */
  readonly options: Locator;
  /** The active (pressed) business. */
  readonly active: Locator;
  readonly confirm: Locator;
  readonly keepCartButton: Locator;
  readonly clearAndSwitchButton: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('group', { name: 'Business' });
    this.options = this.root.getByRole('button');
    this.active = this.root.getByRole('button', { pressed: true });
    this.confirm = page.getByRole('dialog', { name: /^Clear cart and switch to/ });
    this.keepCartButton = this.confirm.getByRole('button', { name: 'Keep cart' });
    this.clearAndSwitchButton = this.confirm.getByRole('button', { name: 'Clear & switch' });
  }

  option(label: string): Locator {
    return this.root.getByRole('button', { name: label, exact: true });
  }

  async switchTo(label: string): Promise<void> {
    await this.option(label).click();
  }
}
