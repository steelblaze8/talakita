import type { Locator, Page } from '@playwright/test';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The sheet that opens when tapping a product with options (HANDOFF_v2 §2). */
export class OptionSheet {
  readonly page: Page;
  readonly root: Locator;
  readonly addButton: Locator;
  readonly cancelButton: Locator;
  /** "Choose Flavor to add." while a required group is missing. */
  readonly status: Locator;
  readonly unitPrice: Locator;
  readonly quantity: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('dialog');
    this.addButton = this.root.getByRole('button', { name: 'Add to order' });
    this.cancelButton = this.root.getByRole('button', { name: 'Cancel' });
    this.status = this.root.getByRole('status');
    this.unitPrice = page.getByTestId('option-unit-price');
    this.quantity = this.root.getByLabel('Quantity', { exact: true });
  }

  /** An option chip: "Okinawa", or "700ml +₱20.00". */
  option(name: string): Locator {
    return this.root.getByRole('button', { name: new RegExp(`^${escape(name)}( \\+₱|$)`) });
  }

  async choose(...names: string[]): Promise<void> {
    for (const n of names) await this.option(n).click();
  }

  /** Chooses options, optionally sets the quantity, taps Add to order and waits for the sheet to close. */
  async add(names: string[], qty?: number): Promise<void> {
    await this.choose(...names);
    if (qty !== undefined) await this.quantity.fill(String(qty));
    await this.addButton.click();
    await this.root.waitFor({ state: 'hidden' });
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
  }
}
