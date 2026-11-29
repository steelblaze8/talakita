import type { Locator, Page } from '@playwright/test';

/** The backup reminder on the order screen. */
export class BackupBanner {
  readonly root: Locator;
  readonly backUpNowButton: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('region', { name: 'Backup reminder' });
    this.backUpNowButton = this.root.getByRole('button', { name: 'Back up now' });
  }

  async backUpNow(): Promise<void> {
    await this.backUpNowButton.click();
  }
}
