import type { Locator, Page } from '@playwright/test';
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
  readonly customer: Locator;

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
    this.customer = this.slip.getByTestId('slip-customer');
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

  async backToHistory(): Promise<void> {
    await this.backToHistoryLink.click();
  }
}
