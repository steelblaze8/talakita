/** "N slips waiting" and its list (specs/v4 F8-10). */
import type { Locator, Page } from '@playwright/test';

export class WaitingSlips {
  readonly root: Locator;
  /** "2 slips waiting" */
  readonly count: Locator;
  readonly printButton: Locator;
  readonly showButton: Locator;
  readonly sheet: Locator;
  readonly rows: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('region', { name: 'Waiting slips' });
    this.count = this.root.getByTestId('waiting-slips-count');
    this.printButton = this.root.getByRole('button', { name: 'Print waiting slips' });
    this.showButton = this.root.getByRole('button', { name: 'Show' });
    this.sheet = page.getByRole('dialog', { name: /slips? waiting$/ });
    this.rows = this.sheet.getByRole('list', { name: 'Waiting slips list' }).getByRole('listitem');
  }

  async printNow(): Promise<void> {
    await this.printButton.click();
  }

  /** Print waiting slips, from the open list. */
  async printFromList(): Promise<void> {
    await this.sheet.getByRole('button', { name: 'Print waiting slips' }).click();
  }

  async show(): Promise<void> {
    await this.showButton.click();
  }

  /** In the list: Remove on the first waiting slip. */
  async removeFirst(): Promise<void> {
    await this.rows.first().getByRole('button', { name: /^Remove #/ }).click();
  }
}
