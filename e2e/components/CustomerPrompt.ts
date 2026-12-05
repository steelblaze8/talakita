import type { Locator, Page } from '@playwright/test';

/** "Who will pay later?" (specs/v4 F3-06): shown by Pay later when no customer was entered. */
export class CustomerPrompt {
  readonly page: Page;
  readonly root: Locator;
  readonly customer: Locator;
  readonly suggestions: Locator;
  readonly saveButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('dialog', { name: 'Who will pay later?' });
    this.customer = this.root.getByLabel('Customer', { exact: true });
    this.suggestions = this.root.getByRole('group', { name: 'Recent customers' }).getByRole('button');
    this.saveButton = this.root.getByRole('button', { name: 'Save unpaid' });
  }

  suggestion(name: string): Locator {
    return this.root.getByRole('group', { name: 'Recent customers' }).getByRole('button', { name, exact: true });
  }

  async pick(name: string): Promise<void> {
    await this.suggestion(name).click();
  }

  async save(): Promise<void> {
    await this.saveButton.click();
  }
}
