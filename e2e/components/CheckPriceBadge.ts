import type { Locator } from '@playwright/test';

/** "Check price" on products saved from a template with an unconfirmed price (HANDOFF_v2 §3). */
export class CheckPriceBadge {
  static readonly TEXT = 'Check price';

  /** The badge inside a row or list. */
  static in(scope: Locator): Locator {
    return scope.getByText(CheckPriceBadge.TEXT);
  }
}
