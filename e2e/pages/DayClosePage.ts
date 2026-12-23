import type { Locator, Page } from '@playwright/test';

type Bill = 1000 | 500 | 200 | 100 | 50 | 20;

/** Close day (HANDOFF_v2 §4): expected vs counted cash, bill counter, re-close, history. */
export class DayClosePage {
  readonly page: Page;
  readonly heading: Locator;
  /** The close (or re-close) form; hidden once the day is closed. */
  readonly form: Locator;
  readonly date: Locator;
  readonly startingCash: Locator;
  readonly countedCash: Locator;
  readonly countBillsOption: Locator;
  readonly coins: Locator;
  readonly varianceNote: Locator;
  readonly saveButton: Locator;
  readonly expectedSales: Locator;
  readonly expectedCash: Locator;
  readonly countedTotal: Locator;
  readonly currentClose: Locator;
  /** "Sales changed since this day was closed." */
  readonly salesChanged: Locator;
  readonly reCloseButton: Locator;
  readonly history: Locator;
  readonly historyRows: Locator;
  readonly reminder: Locator;
  readonly reminderCloseLink: Locator;
  /** "1 unpaid order · ₱89.00 still owed" for the business (specs/v4 F5-05). */
  readonly unpaidOwed: Locator;
  /** "Not in the cash box: GCash ₱79.00" (F10-05). */
  readonly cashless: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 1, name: 'Close day' });
    this.form = page.getByRole('region', { name: /^(Close|Re-close) this day$/ });
    this.date = page.getByLabel('Date', { exact: true });
    this.startingCash = this.form.getByLabel('Starting cash (₱)');
    this.countedCash = this.form.getByLabel('Counted cash (₱)');
    this.countBillsOption = this.form.getByRole('radio', { name: 'Count bills and coins' });
    this.coins = this.form.getByLabel('Coins (₱)');
    this.varianceNote = this.form.getByLabel('Note: why is it over or short?');
    this.saveButton = this.form.getByRole('button', { name: /^Save (re-)?close$/ });
    this.expectedSales = page.getByTestId('expected-sales');
    this.expectedCash = page.getByTestId('expected-cash');
    this.countedTotal = page.getByTestId('counted-total');
    this.currentClose = page.getByRole('region', { name: 'Current close' });
    this.salesChanged = this.currentClose.getByRole('alert');
    this.reCloseButton = this.currentClose.getByRole('button', { name: 'Re-close' });
    this.history = page.getByRole('region', { name: 'Close history' });
    this.historyRows = this.history.getByRole('listitem');
    this.reminder = page.getByRole('region', { name: 'Close day reminder' });
    this.reminderCloseLink = this.reminder.getByRole('link', { name: 'Close day' });
    this.unpaidOwed = page.getByTestId('unpaid-owed');
    this.cashless = page.getByTestId('cashless');
  }

  /** "₱500 bills". */
  bills(value: Bill): Locator {
    return this.form.getByLabel(`₱${value} bills`);
  }

  historyRow(index: number): Locator {
    return this.historyRows.nth(index);
  }

  /** Bill/coin counts of the close; empty values are left alone. */
  async countBills(counts: Partial<Record<Bill, number>>, coinsPesos?: string): Promise<void> {
    await this.countBillsOption.click();
    for (const [value, n] of Object.entries(counts)) {
      await this.bills(Number(value) as Bill).fill(String(n));
    }
    if (coinsPesos !== undefined) await this.coins.fill(coinsPesos);
  }

  async enterStartingCash(pesos: string): Promise<void> {
    await this.startingCash.fill(pesos);
  }

  async writeNote(text: string): Promise<void> {
    await this.varianceNote.fill(text);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
  }

  /** Types the totals, saves, and waits until the form gives way to the current close. */
  async closeWithTotal(counted: string, starting?: string): Promise<void> {
    if (starting !== undefined) await this.startingCash.fill(starting);
    await this.countedCash.fill(counted);
    await this.save();
    await this.form.waitFor({ state: 'hidden' });
    await this.currentClose.waitFor();
  }

  /** The cash box being closed: Grumpy's | Food Stall (F5-04). */
  cashBox(label: string): Locator {
    return this.page.getByRole('group', { name: 'Cash box' }).getByRole('button', { name: label, exact: true });
  }

  async chooseCashBox(label: string): Promise<void> {
    await this.cashBox(label).click();
  }

  async reClose(): Promise<void> {
    await this.reCloseButton.click();
  }

  async pickDate(isoDate: string): Promise<void> {
    await this.date.fill(isoDate);
  }

  /** Opens a history row's details (denominations, note). */
  async expandHistoryRow(index: number): Promise<void> {
    await this.historyRow(index).getByRole('button').click();
  }

  async closeFromReminder(): Promise<void> {
    await this.reminderCloseLink.click();
  }
}
