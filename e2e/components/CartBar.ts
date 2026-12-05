import type { Locator, Page } from '@playwright/test';
import { RepeatLastStepper } from './RepeatLastStepper.ts';

/** The bar at the bottom of the order screen: the Repeat-last stepper, item count + total, Review. */
export class CartBar {
  readonly page: Page;
  /** "4 items · ₱285.03 Review ›" while the cart has items (specs/v4 F3-01). */
  readonly reviewButton: Locator;
  /** Shown instead of the review button while the cart is empty. */
  readonly emptyHint: Locator;
  readonly stepper: RepeatLastStepper;

  constructor(page: Page) {
    this.page = page;
    this.reviewButton = page.getByRole('button', { name: /Review ›/ });
    this.emptyHint = page.getByText('Tap a product to start an order');
    this.stepper = new RepeatLastStepper(page);
  }

  async review(): Promise<void> {
    await this.reviewButton.click();
  }

  /** Current bar text, or null while the cart is empty. */
  async summaryText(): Promise<string | null> {
    return (await this.reviewButton.count()) ? this.reviewButton.textContent() : null;
  }
}
