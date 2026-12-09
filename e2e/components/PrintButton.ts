/** The Print button on a slip, the save confirmation and the paid offers (specs/v4 F8-04, F8-06). */
import type { Locator } from '@playwright/test';

export class PrintButton {
  readonly root: Locator;
  /** Its text says what a tap does: Print slip / Connect printer / Reconnect printer / Printing… */
  readonly button: Locator;
  /** "Slip sent to the printer." */
  readonly sent: Locator;
  readonly error: Locator;
  /** F8-11: "Printed 2 times · last 9:41 AM", or "Waiting for the printer". */
  readonly record: Locator;

  /** `within`: the page or a region holding one Print group. */
  constructor(within: { getByRole: Locator['getByRole'] }) {
    this.root = within.getByRole('group', { name: 'Print' });
    this.button = this.root.getByRole('button');
    this.sent = this.root.getByRole('status');
    this.error = this.root.getByRole('alert');
    this.record = this.root.getByTestId('print-record');
  }

  async tap(): Promise<void> {
    await this.button.click();
  }
}
