import type { Locator, Page } from '@playwright/test';
import { PrintButton } from '../components/PrintButton.ts';
import { BottomNav } from '../components/BottomNav.ts';
import { PaymentSheet } from '../components/PaymentSheet.ts';

/** The Unpaid tab (specs/v4 F4): customers who owe, oldest first, with Pay all and Copy summary. */
export class UnpaidPage {
  readonly page: Page;
  readonly nav: BottomNav;
  readonly heading: Locator;
  /** One section per customer, in list order. */
  readonly groups: Locator;
  /** The customer names, in list order. */
  readonly customers: Locator;
  readonly emptyHint: Locator;
  readonly takeOrderLink: Locator;
  readonly paymentSheet: PaymentSheet;
  /** "Grumpy's ₱178.00" rows on the Pay all sheet (F4-12). */
  readonly paymentBusinesses: Locator;
  readonly summarySheet: Locator;
  readonly summaryText: Locator;
  readonly copySummaryButton: Locator;

  /** "Ask" after Pay all (specs/v4 F8-08). */
  readonly printOffer: Locator;
  readonly printOfferButton: PrintButton;

  constructor(page: Page) {
    this.printOffer = page.getByRole('dialog', { name: /^Paid \d+ orders?$/ });
    this.printOfferButton = new PrintButton(this.printOffer);
    this.page = page;
    this.nav = new BottomNav(page);
    this.heading = page.getByRole('heading', { level: 1, name: 'Unpaid' });
    this.groups = page.getByRole('region', { name: /^Customer / });
    this.customers = this.groups.getByTestId('group-customer');
    this.emptyHint = page.getByText('No unpaid orders.');
    this.takeOrderLink = page.getByRole('link', { name: 'Take an order' });
    this.paymentSheet = new PaymentSheet(page);
    this.paymentBusinesses = this.paymentSheet.root.getByTestId('payment-business');
    this.summarySheet = page.getByRole('dialog', { name: /^Summary for / });
    this.summaryText = this.summarySheet.getByLabel('Summary');
    this.copySummaryButton = this.summarySheet.getByRole('button', { name: 'Copy summary' });
  }

  async open(): Promise<void> {
    await this.nav.open('Unpaid');
  }

  /** All | Grumpy's | Food Stall (F4-03). */
  filter(label: string): Locator {
    return this.page.getByRole('group', { name: 'Business filter' }).getByRole('button', { name: label, exact: true });
  }

  async filterBy(label: string): Promise<void> {
    await this.filter(label).click();
  }

  group(customer: string): Locator {
    return this.page.getByRole('region', { name: `Customer ${customer}` });
  }

  /** "₱308.00". */
  groupTotal(customer: string): Locator {
    return this.group(customer).getByTestId('group-total');
  }

  /** "3 orders · 2 days". */
  groupMeta(customer: string): Locator {
    return this.group(customer).getByTestId('group-meta');
  }

  orderRows(customer: string): Locator {
    return this.group(customer).getByRole('listitem');
  }

  payAllButton(customer: string): Locator {
    return this.group(customer).getByRole('button', { name: 'Pay all' });
  }

  async payAll(customer: string): Promise<void> {
    await this.payAllButton(customer).click();
  }

  /** Opens the n-th (0-based, oldest first) order of a customer. */
  async openOrder(customer: string, index = 0): Promise<void> {
    await this.orderRows(customer).nth(index).getByRole('link').click();
  }

  /** Holds a finger on the customer's name for 0.8 s (a long press), then waits for the summary sheet (F4-11). */
  async longPress(customer: string): Promise<void> {
    await this.group(customer).getByTestId('group-customer').click({ delay: 800 });
    await this.summarySheet.waitFor();
  }

  async copySummary(): Promise<void> {
    await this.copySummaryButton.click();
  }
}
