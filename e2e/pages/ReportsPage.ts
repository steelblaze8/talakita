import type { Locator, Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';

/** Reports tab: daily/quarterly summary, Senior/PWD log, tax estimate, by phone/option, day close status. */
export class ReportsPage {
  readonly page: Page;
  readonly nav: BottomNav;
  /** The Today / chosen day / quarter summary card. */
  readonly summary: Locator;
  /** Sold: net of orders created in the period, paid or not (specs/v4 F5). */
  readonly netSales: Locator;
  /** Collected: paid in the period (F5-01). */
  readonly collected: Locator;
  /** Unpaid now, any date (F5-01). */
  readonly unpaidNow: Locator;
  /** Sold / Collected / Unpaid per business plus All (F5-01). */
  readonly byBusiness: Locator;
  /** "1 (₱10.03)". */
  readonly voided: Locator;
  readonly date: Locator;
  /** specs/v4 F12. */
  readonly comparison: Locator;
  readonly chart: Locator;
  readonly chartBars: Locator;
  readonly chartReadout: Locator;
  readonly bestSellers: Locator;
  readonly bestSellerRows: Locator;
  readonly from: Locator;
  readonly to: Locator;
  readonly seniorPwdLog: Locator;
  readonly taxEstimate: Locator;
  readonly taxEstimateAmount: Locator;
  readonly taxYearToDate: Locator;
  readonly taxNote: Locator;
  readonly openSettingsLink: Locator;
  readonly byPhone: Locator;
  readonly byOption: Locator;
  readonly closeDayLink: Locator;
  /** "Includes 2 late entries" under the summary (specs/v4 F9-11). */
  readonly lateEntries: Locator;
  readonly dayCloseStatus: Locator;
  readonly combinedClose: Locator;
  /** "All phones synced" / "Phone B last synced …" (cloud sync only). */
  readonly syncCoverage: Locator;

  constructor(page: Page) {
    this.syncCoverage = page.getByTestId('sync-coverage');
    this.page = page;
    this.nav = new BottomNav(page);
    this.summary = page.getByRole('region', { name: /Today|Q\d \d{4}/ }).first();
    this.netSales = page.getByTestId('net-sales');
    this.collected = page.getByTestId('collected');
    this.unpaidNow = page.getByTestId('unpaid-now');
    this.byBusiness = page.getByRole('table', { name: 'By business' });
    this.voided = page.getByTestId('voided');
    this.date = page.getByLabel('Date');
    this.comparison = page.getByTestId('comparison');
    this.chart = page.getByRole('group', { name: 'Sold over time' });
    this.chartBars = this.chart.getByRole('button');
    this.chartReadout = page.getByTestId('chart-readout');
    this.bestSellers = page.getByRole('region', { name: 'Best sellers' });
    this.bestSellerRows = this.bestSellers.getByRole('listitem');
    this.from = page.getByLabel('From', { exact: true });
    this.to = page.getByLabel('To', { exact: true });
    this.seniorPwdLog = page.getByRole('region', { name: 'Senior/PWD log' });
    this.taxEstimate = page.getByRole('region', { name: 'Tax estimate' });
    this.taxEstimateAmount = page.getByTestId('tax-estimate');
    this.taxYearToDate = page.getByTestId('tax-ytd');
    this.taxNote = this.taxEstimate.getByRole('note');
    this.openSettingsLink = page.getByRole('link', { name: 'Open Settings' });
    this.byPhone = page.getByRole('table', { name: 'By phone' });
    this.byOption = page.getByRole('region', { name: 'Sales by option' });
    this.closeDayLink = page.getByRole('link', { name: 'Close day' });
    this.lateEntries = page.getByTestId('late-entries');
    this.dayCloseStatus = page.getByRole('region', { name: 'Day close' });
    this.combinedClose = page.getByTestId('combined-close');
  }

  /** All | Grumpy's | Food Stall (F5-02). */
  businessFilter(label: string): Locator {
    return this.page.getByRole('group', { name: 'Business filter' }).getByRole('button', { name: label, exact: true });
  }

  async filterBy(label: string): Promise<void> {
    await this.businessFilter(label).click();
  }

  /** A row of the By business table: "Grumpy's", "Food Stall" or "All". */
  businessRow(label: string): Locator {
    return this.byBusiness.getByRole('row', { name: new RegExp(`^${label} `) });
  }

  /** Row n of the Senior/PWD log (0 = header). */
  seniorPwdLogRow(n: number): Locator {
    return this.seniorPwdLog.getByRole('row').nth(n);
  }

  /** "By Flavor", "By Size"… inside Sales by option. */
  optionTable(group: string): Locator {
    return this.byOption.getByRole('table', { name: `By ${group}` });
  }

  async open(): Promise<void> {
    await this.nav.open('Reports');
  }

  async showPeriod(period: 'Day' | 'Week' | 'Month' | 'Quarter' | 'Custom'): Promise<void> {
    await this.page.getByRole('radio', { name: period, exact: true }).click();
  }

  async showQuarter(): Promise<void> {
    await this.showPeriod('Quarter');
  }

  /** Collected by GCash, Maya or cash (F10-07). */
  collectedBy(method: 'cash' | 'gcash' | 'maya'): Locator {
    return this.page.getByTestId(`collected-${method}`);
  }

  async rankBy(rank: 'Quantity' | 'Sales'): Promise<void> {
    await this.bestSellers.getByRole('radio', { name: rank }).click();
  }

  async showAllBestSellers(): Promise<void> {
    await this.bestSellers.getByRole('button', { name: /^Show all / }).click();
  }

  async pickWeek(index: number): Promise<void> {
    await this.page.getByRole('combobox', { name: 'Week' }).selectOption({ index });
  }

  async tapBar(name: RegExp): Promise<void> {
    await this.chart.getByRole('button', { name }).click();
  }

  async pickDate(isoDate: string): Promise<void> {
    await this.date.fill(isoDate);
  }

  /** "Open Settings" link shown when the tax type isn't set. */
  async openSettings(): Promise<void> {
    await this.openSettingsLink.click();
    await this.page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  }

  async openCloseDay(): Promise<void> {
    await this.closeDayLink.click();
    await this.page.getByRole('heading', { level: 1, name: 'Close day' }).waitFor();
  }
}
