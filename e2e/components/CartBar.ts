import type { Locator, Page } from '@playwright/test';

/** The bar at the bottom of the order screen: Repeat last, item count + total, Checkout. */
export class CartBar {
  readonly page: Page;
  /** "4 items · ₱285.03 Checkout ›" while the cart has items. */
  readonly checkoutButton: Locator;
  /** Shown instead of the checkout button while the cart is empty. */
  readonly emptyHint: Locator;
  readonly repeatLastButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.checkoutButton = page.getByRole('button', { name: /Checkout ›/ });
    this.emptyHint = page.getByText('Tap a product to start an order');
    this.repeatLastButton = page.getByRole('button', { name: /^Repeat last/ });
  }

  /** Repeat last for a specific line, e.g. "Milktea – Okinawa, 500ml". */
  repeatLastFor(lineName: string): Locator {
    return this.page.getByRole('button', { name: `Repeat last: add another ${lineName}`, exact: true });
  }

  async checkout(): Promise<void> {
    await this.checkoutButton.click();
  }

  async repeatLast(): Promise<void> {
    await this.repeatLastButton.click();
  }

  /** Current bar text, or null while the cart is empty. */
  async summaryText(): Promise<string | null> {
    return (await this.checkoutButton.count()) ? this.checkoutButton.textContent() : null;
  }
}
