import type { Locator, Page } from '@playwright/test';

/** Short status messages ("Order saved.", "Settings saved.", "Backup shared."). */
export class Toast {
  readonly page: Page;
  /** Every status message on screen. */
  readonly all: Locator;

  constructor(page: Page) {
    this.page = page;
    this.all = page.getByRole('status');
  }

  /** A status message containing `text`. */
  message(text: string | RegExp): Locator {
    return this.all.filter({ hasText: text });
  }
}
