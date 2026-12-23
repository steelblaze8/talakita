import type { Locator, Page } from '@playwright/test';

/** The Paid sheet (specs/v4 F3-04): cash received, quick chips, live change, Done. */
export class PaymentSheet {
  readonly page: Page;
  readonly root: Locator;
  readonly amountDue: Locator;
  readonly cashReceived: Locator;
  /** "Change: ₱62.00". */
  readonly change: Locator;
  /** "Short by ₱16.00" or a bad-amount message. */
  readonly problem: Locator;
  readonly doneButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('dialog', { name: 'Payment' });
    this.amountDue = this.root.getByTestId('payment-due');
    this.cashReceived = this.root.getByLabel('Cash received (optional)');
    this.change = this.root.getByTestId('change');
    this.problem = this.root.getByRole('alert');
    this.doneButton = this.root.getByRole('button', { name: 'Done' });
  }

  /** "Exact", "₱100", "₱200", "₱500", "₱1000". */
  chip(label: string): Locator {
    return this.root.getByRole('button', { name: label, exact: true });
  }

  /** Cash | GCash | Maya (specs/v4 F10-01). */
  method(label: 'Cash' | 'GCash' | 'Maya'): Locator {
    return this.root.getByRole('radio', { name: label, exact: true });
  }

  async payBy(label: 'Cash' | 'GCash' | 'Maya'): Promise<void> {
    await this.method(label).click();
  }

  async enterCash(pesos: string): Promise<void> {
    await this.cashReceived.fill(pesos);
  }

  async choose(label: string): Promise<void> {
    await this.chip(label).click();
  }

  async done(): Promise<void> {
    await this.doneButton.click();
  }
}
