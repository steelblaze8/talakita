/** The sync status chip on every screen while signed in, and its detail sheet (HANDOFF_E9 §7). */
import type { Locator, Page } from '@playwright/test';

export class SyncChip {
  readonly chip: Locator;
  readonly sheet: Locator;
  readonly detail: Locator;
  readonly syncNowButton: Locator;
  readonly closeButton: Locator;

  constructor(page: Page) {
    this.chip = page.getByTestId('sync-chip');
    this.sheet = page.getByRole('dialog', { name: 'Cloud sync' });
    this.detail = this.sheet.getByTestId('sync-detail');
    this.syncNowButton = this.sheet.getByRole('button', { name: 'Sync now' });
    this.closeButton = this.sheet.getByRole('button', { name: 'Close' });
  }

  async openDetails(): Promise<void> {
    await this.chip.click();
  }
}
