import type { Locator, Page } from '@playwright/test';

/** "Void this order?" sheet on a slip. */
export class VoidSheet {
  readonly root: Locator;
  readonly reason: Locator;
  readonly voidButton: Locator;
  readonly keepButton: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('dialog', { name: 'Void this order?' });
    this.reason = this.root.getByLabel('Reason');
    this.voidButton = this.root.getByRole('button', { name: 'Void order' });
    this.keepButton = this.root.getByRole('button', { name: 'Keep order' });
    this.error = this.root.getByRole('alert');
  }

  /** A one-tap reason chip, e.g. "Entered twice". */
  quickReason(text: string): Locator {
    return this.root.getByRole('button', { name: text });
  }

  async chooseQuickReason(text: string): Promise<void> {
    await this.quickReason(text).click();
  }

  async confirm(): Promise<void> {
    await this.voidButton.click();
  }

  async keep(): Promise<void> {
    await this.keepButton.click();
    await this.root.waitFor({ state: 'hidden' });
  }
}
