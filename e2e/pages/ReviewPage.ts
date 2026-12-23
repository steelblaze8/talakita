import type { Locator, Page } from '@playwright/test';
import { CustomerPrompt } from '../components/CustomerPrompt.ts';
import { PaymentSheet } from '../components/PaymentSheet.ts';
import { ClosedDayWarning, SaleTimeBanner, SaleTimeSheet } from '../components/SaleTime.ts';

export type Discount = 'None' | 'Senior' | 'PWD';

/**
 * Review (specs/v4 F3-02, replaces Checkout): business, lines with +/−/remove,
 * Senior/PWD marking, totals, an optional customer, Pay later and Paid.
 */
export class ReviewPage {
  readonly page: Page;
  readonly lines: Locator;
  readonly emptyHint: Locator;
  readonly totals: Locator;
  readonly amountDue: Locator;
  readonly seniorPwdButton: Locator;
  readonly addNameIdButton: Locator;
  readonly beneficiaryName: Locator;
  readonly beneficiaryId: Locator;
  /** The business this order is for, in its colour. */
  readonly businessTag: Locator;
  readonly customer: Locator;
  /** Notes (specs/v4 F11): the sheet for one line, and the order's own. */
  readonly noteSheet: Locator;
  readonly addOrderNoteButton: Locator;
  readonly orderNote: Locator;
  readonly customerSuggestions: Locator;
  readonly payLaterButton: Locator;
  /** "Paid ₱138.00". */
  readonly paidButton: Locator;
  readonly paymentSheet: PaymentSheet;
  readonly customerPrompt: CustomerPrompt;
  /** Edit mode (specs/v4 F4-06). */
  readonly saveChangesButton: Locator;
  /** "Nothing left on this order": void it instead (F4-07). */
  readonly nothingLeft: Locator;
  readonly voidInsteadButton: Locator;
  /** Late entries (specs/v4 F9): "Sale time: Now" row, its sheet, the banner and the closed-day warning. */
  readonly saleTimeButton: Locator;
  readonly saleTimeSheet: SaleTimeSheet;
  readonly saleTimeBanner: SaleTimeBanner;
  readonly closedDayWarning: ClosedDayWarning;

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
    this.businessTag = page.getByRole('main').getByTestId('business-tag');
    this.customer = page.getByLabel('Customer (optional)');
    this.noteSheet = page.getByRole('dialog', { name: /^Note for / });
    this.addOrderNoteButton = page.getByRole('button', { name: '+ Add order note' });
    this.orderNote = page.getByLabel('Order note');
    this.customerSuggestions = page.getByRole('group', { name: 'Recent customers' }).getByRole('button');
    this.payLaterButton = page.getByRole('button', { name: 'Pay later' });
    this.paidButton = page.getByRole('button', { name: /^Paid/ });
    this.paymentSheet = new PaymentSheet(page);
    this.customerPrompt = new CustomerPrompt(page);
    this.saveChangesButton = page.getByRole('button', { name: 'Save changes' });
    this.nothingLeft = page.getByText('Nothing left on this order.');
    this.voidInsteadButton = page.getByRole('button', { name: 'Void order…' });
    this.saleTimeButton = page.getByRole('button', { name: /^Sale time: / });
    this.saleTimeSheet = new SaleTimeSheet(page);
    this.saleTimeBanner = new SaleTimeBanner(page);
    this.closedDayWarning = new ClosedDayWarning(page);
  }

  async openSaleTime(): Promise<void> {
    await this.saleTimeButton.click();
  }

  /** Sale time sheet → a day ('YYYY-MM-DD') and time ('HH:mm') → Use this sale time. */
  async recordFor(dateKey: string, time: string): Promise<void> {
    await this.openSaleTime();
    await this.saleTimeSheet.pickDay(dateKey);
    await this.saleTimeSheet.setTime(time);
    await this.saleTimeSheet.use();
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

  customerSuggestion(name: string): Locator {
    return this.page.getByRole('group', { name: 'Recent customers' }).getByRole('button', { name, exact: true });
  }

  /** "+ Add note", or the line's note itself. */
  noteButton(lineName: string): Locator {
    return this.line(lineName).getByRole('button', { name: /^(Add|Change) note for / });
  }

  /** Writes a line's note; an empty one removes it. */
  async writeNote(lineName: string, note: string): Promise<void> {
    await this.noteButton(lineName).click();
    await this.noteSheet.getByLabel('Note', { exact: true }).fill(note);
    await this.noteSheet.getByRole('button', { name: 'Save note' }).click();
    await this.noteSheet.waitFor({ state: 'hidden' });
  }

  async addOrderNote(note: string): Promise<void> {
    await this.addOrderNoteButton.click();
    await this.orderNote.fill(note);
  }

  async enterCustomer(name: string): Promise<void> {
    await this.customer.fill(name);
  }

  /** Paid: opens the payment sheet. */
  async paid(): Promise<void> {
    await this.paidButton.click();
  }

  async payLater(): Promise<void> {
    await this.payLaterButton.click();
  }

  /** Paid → Done with no cash entered: the quickest sale (F3-08). */
  async save(): Promise<void> {
    await this.paid();
    await this.paymentSheet.done();
  }

  async saveChanges(): Promise<void> {
    await this.saveChangesButton.click();
  }

  /** Paid → cash → Done. */
  async payCash(pesos: string): Promise<void> {
    await this.paid();
    await this.paymentSheet.enterCash(pesos);
    await this.paymentSheet.done();
  }
}
