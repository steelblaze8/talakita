import type { Locator, Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';

/** History tab: orders grouped by Manila day, newest first. */
export class HistoryPage {
  readonly page: Page;
  readonly nav: BottomNav;
  /** The newest day group (a region named by its date, e.g. "2026-11-29"). */
  readonly latestDay: Locator;
  readonly latestDayHeading: Locator;
  /** Order rows of the newest day, newest first. */
  readonly latestOrders: Locator;
  readonly phoneFilter: Locator;
  readonly emptyHint: Locator;
  readonly showMoreButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nav = new BottomNav(page);
    this.latestDay = page.getByRole('region', { name: /^\d{4}-\d{2}-\d{2}$/ }).first();
    this.latestDayHeading = this.latestDay.getByRole('heading');
    this.latestOrders = this.latestDay.getByRole('listitem');
    this.phoneFilter = page.getByLabel('Phone');
    this.emptyHint = page.getByText('No orders in the last 7 days.');
    this.showMoreButton = page.getByRole('button', { name: 'Show 7 more days' });
  }

  /** A day group by its Manila date key, e.g. '2026-12-09'. */
  day(dateKey: string): Locator {
    return this.page.getByRole('region', { name: dateKey, exact: true });
  }

  /** The order rows of a day. */
  ordersOn(dateKey: string): Locator {
    return this.day(dateKey).getByRole('listitem');
  }

  /** An order's link, by its amount, e.g. /₱120\.00/, or /voided/. */
  orderLink(name: RegExp): Locator {
    return this.latestDay.getByRole('link', { name });
  }

  /** An order's link on any day shown, by its amount. */
  orderLinkOnAnyDay(name: RegExp): Locator {
    return this.page.getByRole('main').getByRole('link', { name });
  }

  /** The business label on an order row (specs/v4 F1-06). */
  businessOf(order: Locator): Locator {
    return order.getByTestId('business-tag');
  }

  /** The amount shown on an order row (struck through when voided). */
  amountOf(order: Locator): Locator {
    return order.getByTestId('order-amount');
  }

  /** "Last 14 days" after Show more. */
  rangeLabel(days: number): Locator {
    return this.page.getByText(`Last ${days} days`, { exact: true });
  }

  async open(): Promise<void> {
    await this.nav.open('History');
  }

  /** Opens the slip of the order at `index` in the newest day (0 = newest). */
  async openOrderAt(index: number): Promise<void> {
    await this.latestOrders.nth(index).getByRole('link').click();
  }

  async openOrderOnAnyDay(name: RegExp): Promise<void> {
    await this.orderLinkOnAnyDay(name).first().click();
  }

  async openOrder(name: RegExp): Promise<void> {
    await this.orderLink(name).first().click();
  }

  async filterByPhone(label: string): Promise<void> {
    await this.phoneFilter.selectOption({ label });
  }

  async showMoreDays(): Promise<void> {
    await this.showMoreButton.click();
  }
}
