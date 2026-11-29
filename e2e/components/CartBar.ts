import type { Locator, Page } from '@playwright/test';
import { RepeatLastStepper } from './RepeatLastStepper.ts';

/** The bar at the bottom of the order screen: the Repeat-last stepper, item count + total, Checkout. */
export class CartBar {
  readonly page: Page;
  /** "4 items · ₱285.03 Checkout ›" while the cart has items. */
  readonly checkoutButton: Locator;
  /** Shown instead of the checkout button while the cart is empty. */
  readonly emptyHint: Locator;
  readonly stepper: RepeatLastStepper;

  constructor(page: Page) {
    this.page = page;
    this.checkoutButton = page.getByRole('button', { name: /Checkout ›/ });
    this.emptyHint = page.getByText('Tap a product to start an order');
    this.stepper = new RepeatLastStepper(page);
  }

  async checkout(): Promise<void> {
    await this.checkoutButton.click();
  }

  /** Current bar text, or null while the cart is empty. */
  async summaryText(): Promise<string | null> {
    return (await this.checkoutButton.count()) ? this.checkoutButton.textContent() : null;
  }
}
