import type { Locator, Page } from '@playwright/test';
import { PrintButton } from '../components/PrintButton.ts';
import { PaymentSheet } from '../components/PaymentSheet.ts';
import { VoidSheet } from '../components/VoidSheet.ts';

/** The order slip shown after Save (and from History). */
export class SlipPage {
  readonly page: Page;
  readonly slip: Locator;
  /** "Order saved." right after Save. */
  readonly savedMessage: Locator;
  readonly amountDue: Locator;
  readonly change: Locator;
  /** The mandatory "This is not an official receipt/invoice." line. */
  readonly footer: Locator;
  /** "Powered by TalaKita · <developer>", just above the footer. */
  readonly poweredBy: Locator;
  readonly newOrderButton: Locator;
  readonly voidButton: Locator;
  readonly backToHistoryLink: Locator;
  readonly voidSheet: VoidSheet;
  /** The business label on the slip, in its colour (specs/v4 F1-06). */
  readonly businessTag: Locator;
  /** The business's full name at the top (specs/v4 F3-09). */
  readonly businessName: Locator;
  /** PAID or UNPAID (F3-09). */
  readonly status: Locator;
  /** "Late entry · Entered Dec 10, 9:14 AM" under the slip (specs/v4 F9-10). */
  readonly lateEntry: Locator;
  readonly customer: Locator;
  /** "Paid by GCash" (F10-08); nothing for cash. */
  readonly paidBy: Locator;
  /** "Paid together with 2 other orders" (F4-05). */
  readonly paidTogether: Locator;
  readonly markPaidButton: Locator;
  readonly editButton: Locator;
  readonly changeCustomerButton: Locator;
  readonly backToUnpaidLink: Locator;
  readonly paymentSheet: PaymentSheet;
  /** specs/v4 F8-06. */
  readonly print: PrintButton;
  /** "Ask" after Mark paid (F8-08). */
  readonly paidPrintOffer: PrintButton;
  readonly customerSheet: Locator;
  readonly customerField: Locator;

  constructor(page: Page) {
    this.page = page;
    this.slip = page.getByRole('article', { name: 'Order slip' });
    this.savedMessage = page.getByRole('status').filter({ hasText: 'Order saved.' });
    this.amountDue = page.getByTestId('slip-amount-due');
    this.change = page.getByTestId('slip-change');
    this.footer = this.slip.getByTestId('slip-footer');
    this.poweredBy = this.slip.getByTestId('slip-powered-by');
    this.newOrderButton = page.getByRole('button', { name: 'New order' });
    this.voidButton = page.getByRole('button', { name: 'Void order…' });
    this.backToHistoryLink = page.getByRole('link', { name: '‹ Back to history' });
    this.voidSheet = new VoidSheet(page);
    this.businessTag = this.slip.getByTestId('business-tag');
    this.businessName = this.slip.getByRole('heading', { level: 2 });
    this.status = this.slip.getByTestId('slip-status');
    this.lateEntry = page.getByTestId('late-entry');
    this.customer = this.slip.getByTestId('slip-customer');
    this.paidBy = this.slip.getByTestId('slip-paid-by');
    this.paidTogether = this.slip.getByTestId('slip-paid-together');
    this.markPaidButton = page.getByRole('button', { name: 'Mark paid' });
    this.editButton = page.getByRole('button', { name: 'Edit order' });
    this.changeCustomerButton = page.getByRole('button', { name: 'Change customer' });
    this.backToUnpaidLink = page.getByRole('link', { name: '‹ Back to unpaid' });
    this.paymentSheet = new PaymentSheet(page);
    this.print = new PrintButton(page);
    this.paidPrintOffer = new PrintButton(page.getByRole('region', { name: 'Print the paid slip' }));
    this.customerSheet = page.getByRole('dialog', { name: 'Change customer' });
    this.customerField = this.customerSheet.getByLabel('Customer', { exact: true });
  }

  async startNewOrder(): Promise<void> {
    await this.newOrderButton.click();
  }

  async openVoid(): Promise<void> {
    await this.voidButton.click();
  }

  /** Void order… → type a reason → Void order, and wait for the slip to show VOIDED. */
  async voidOrder(reason: string): Promise<void> {
    await this.openVoid();
    await this.voidSheet.reason.fill(reason);
    await this.voidSheet.confirm();
    await this.slip.filter({ hasText: 'VOIDED' }).waitFor();
  }

  /** Mark paid → (cash) → Done (F4-04). */
  async markPaid(cash?: string): Promise<void> {
    await this.markPaidButton.click();
    if (cash !== undefined) await this.paymentSheet.choose(cash);
    await this.paymentSheet.done();
  }

  async edit(): Promise<void> {
    await this.editButton.click();
  }

  /** Change customer → type → Save (F4-10). */
  async changeCustomer(name: string): Promise<void> {
    await this.changeCustomerButton.click();
    await this.customerField.fill(name);
    await this.customerSheet.getByRole('button', { name: 'Save' }).click();
    await this.customerSheet.waitFor({ state: 'hidden' });
  }

  async backToUnpaid(): Promise<void> {
    await this.backToUnpaidLink.click();
  }

  async backToHistory(): Promise<void> {
    await this.backToHistoryLink.click();
  }
}
