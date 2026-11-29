import type { Locator, Page } from '@playwright/test';

/** `[ − ] Milktea – Okinawa, 700ml ×2 [ + ]` above the cart bar (HANDOFF_v3 E6), plus its Undo toast. */
export class RepeatLastStepper {
  readonly page: Page;
  readonly root: Locator;
  /** "Pancit ×2" / "Pancit (Senior) ×1". */
  readonly line: Locator;
  readonly increaseButton: Locator;
  readonly decreaseButton: Locator;
  readonly undoToast: Locator;
  readonly undoButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('group', { name: 'Last added' });
    this.line = this.root.getByTestId('last-line');
    this.increaseButton = this.root.getByRole('button', { name: /^Increase quantity of / });
    this.decreaseButton = this.root.getByRole('button', { name: /^Decrease quantity of / });
    this.undoToast = page.getByRole('status').filter({ hasText: /^Removed / });
    this.undoButton = this.undoToast.getByRole('button', { name: 'Undo' });
  }

  /** The + button for a specific line, e.g. "Increase quantity of Milktea – Okinawa, 500ml". */
  increaseButtonFor(lineName: string): Locator {
    return this.root.getByRole('button', { name: `Increase quantity of ${lineName}`, exact: true });
  }

  decreaseButtonFor(lineName: string): Locator {
    return this.root.getByRole('button', { name: `Decrease quantity of ${lineName}`, exact: true });
  }

  async increase(times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await this.increaseButton.click();
  }

  async decrease(times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await this.decreaseButton.click();
  }

  async undo(): Promise<void> {
    await this.undoButton.click();
  }
}
