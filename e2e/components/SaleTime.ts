import type { Locator, Page } from '@playwright/test';

/** "Recording for Wed, Dec 9 · 6:30 PM · Back to now" on the Order and Review screens (specs/v4 F9-05). */
export class SaleTimeBanner {
  readonly root: Locator;
  readonly backToNowButton: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('region', { name: 'Sale time' });
    this.backToNowButton = this.root.getByRole('button', { name: 'Back to now' });
  }

  async backToNow(): Promise<void> {
    await this.backToNowButton.click();
  }
}

/** The Sale time sheet on Review (specs/v4 F9-01): Now, Yesterday, Pick a day, Time. */
export class SaleTimeSheet {
  readonly root: Locator;
  readonly nowButton: Locator;
  readonly yesterdayButton: Locator;
  readonly day: Locator;
  readonly dayOptions: Locator;
  readonly time: Locator;
  readonly useButton: Locator;
  /** "Sale time can’t be in the future". */
  readonly error: Locator;
  /** "This sale counts in Q4 2026…" (F9-13). */
  readonly quarterNote: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('dialog', { name: 'Sale time' });
    this.nowButton = this.root.getByRole('button', { name: 'Now', exact: true });
    this.yesterdayButton = this.root.getByRole('button', { name: 'Yesterday', exact: true });
    this.day = this.root.getByLabel('Pick a day');
    this.dayOptions = this.day.getByRole('option');
    this.time = this.root.getByLabel('Time', { exact: true });
    this.useButton = this.root.getByRole('button', { name: 'Use this sale time' });
    this.error = this.root.getByRole('alert');
    this.quarterNote = this.root.getByTestId('quarter-note');
  }

  async chooseNow(): Promise<void> {
    await this.nowButton.click();
  }

  async chooseYesterday(): Promise<void> {
    await this.yesterdayButton.click();
  }

  /** A day key, e.g. '2026-12-07'. */
  async pickDay(dateKey: string): Promise<void> {
    await this.day.selectOption(dateKey);
  }

  /** 'HH:mm', e.g. '18:30'. */
  async setTime(time: string): Promise<void> {
    await this.time.fill(time);
  }

  async use(): Promise<void> {
    await this.useButton.click();
  }
}

/** "Dec 9 is already closed for Grumpy's." before saving a late entry (specs/v4 F9-08). */
export class ClosedDayWarning {
  readonly root: Locator;
  readonly saveAnywayButton: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('dialog', { name: /is already closed for/ });
    this.saveAnywayButton = this.root.getByRole('button', { name: 'Save anyway' });
    this.cancelButton = this.root.getByRole('button', { name: 'Cancel' });
  }

  async saveAnyway(): Promise<void> {
    await this.saveAnywayButton.click();
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
  }
}
