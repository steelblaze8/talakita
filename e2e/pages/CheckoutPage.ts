import type { Locator, Page } from '@playwright/test';

export type Discount = 'None' | 'Senior' | 'PWD';

/** Checkout (HANDOFF §6.3): lines with +/−/remove, Senior/PWD marking, cash and change, Save. */
export class CheckoutPage {
  readonly page: Page;
  readonly lines: Locator;
  readonly emptyHint: Locator;
  readonly totals: Locator;
  readonly amountDue: Locator;
  readonly seniorPwdButton: Locator;
  readonly addNameIdButton: Locator;
  readonly beneficiaryName: Locator;
  readonly beneficiaryId: Locator;
  readonly cashReceived: Locator;
  readonly shortBy: Locator;
  readonly change: Locator;
  readonly saveButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.lines = page.getByRole('list', { name: 'Order items' }).getByRole('listitem');
    this.emptyHint = page.getByText('No items in this order yet.');
    this.totals = page.getByLabel('Totals');
    this.amountDue = page.getByTestId('amount-due');
    this.seniorPwdButton = page.getByRole('button', { name: 'Senior / PWD' });
    this.addNameIdButton = page.getByRole('button', { name: '+ Add name / ID' });
    this.beneficiaryName = page.getByLabel('Name', { exact: true });
    this.beneficiaryId = page.getByLabel('ID number');
    this.cashReceived = page.getByLabel('Cash received (optional)');
    this.shortBy = page.getByRole('alert');
    this.change = page.getByTestId('change');
    this.saveButton = page.getByRole('button', { name: /^Save/ });
  }

  /** A line by its display name, e.g. "Pancit" or "Milktea – Okinawa, 700ml". */
  line(name: string): Locator {
    return this.page.getByRole('listitem', { name, exact: true });
  }

  /** Lines whose display name matches, e.g. /^Milktea – /. */
  linesNamed(name: RegExp): Locator {
    return this.page.getByRole('listitem', { name });
  }

  lineAt(index: number): Locator {
    return this.lines.nth(index);
  }

  quantityOf(name: string): Locator {
    // exact: getByLabel matches substrings, and the order screen's stepper says "Decrease quantity of …".
    return this.page.getByLabel(`Quantity of ${name}`, { exact: true });
  }

  discountRadio(lineName: string, discount: Discount): Locator {
    return this.page.getByRole('radiogroup', { name: `Discount for ${lineName}` }).getByRole('radio', { name: discount });
  }

  async increase(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `More ${name}` }).click();
  }

  async decrease(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `Less ${name}` }).click();
  }

  async remove(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `Remove ${name}` }).click();
  }

  /** Opens Senior/PWD marking (once per checkout). */
  async showDiscounts(): Promise<void> {
    await this.seniorPwdButton.click();
  }

  async markDiscount(lineName: string, discount: Discount): Promise<void> {
    await this.discountRadio(lineName, discount).click();
  }

  /** Sets the discount of the line at `index` (lines split when one of several is marked). */
  async markDiscountAt(index: number, discount: Discount): Promise<void> {
    await this.lineAt(index).getByRole('radio', { name: discount }).click();
  }

  async addBeneficiary(name: string, idNumber: string): Promise<void> {
    await this.addNameIdButton.click();
    await this.beneficiaryName.fill(name);
    await this.beneficiaryId.fill(idNumber);
  }

  async enterCash(pesos: string): Promise<void> {
    await this.cashReceived.fill(pesos);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
  }
}
