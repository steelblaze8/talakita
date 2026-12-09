/** Settings → Printer (specs/v4 F8-01..04). */
import type { Locator, Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';

export class PrinterSettingsPage {
  readonly root: Locator;
  /** "PT-210: connected", "No printer yet", … */
  readonly status: Locator;
  readonly error: Locator;
  readonly connectButton: Locator;
  readonly reconnectButton: Locator;
  readonly testPrintButton: Locator;
  readonly forgetButton: Locator;
  readonly testSent: Locator;
  /** F8-03 (iPhone). */
  readonly needsChrome: Locator;
  /** Every print-related button in the section. */
  readonly buttons: Locator;
  private readonly nav: BottomNav;

  constructor(page: Page) {
    this.nav = new BottomNav(page);
    this.root = page.getByRole('region', { name: 'Printer' });
    this.status = this.root.getByTestId('printer-status');
    this.error = this.root.getByRole('alert');
    this.connectButton = this.root.getByRole('button', { name: 'Connect printer' });
    this.reconnectButton = this.root.getByRole('button', { name: 'Reconnect printer' });
    this.testPrintButton = this.root.getByRole('button', { name: 'Test print' });
    this.forgetButton = this.root.getByRole('button', { name: 'Forget printer' });
    this.testSent = this.root.getByRole('status').filter({ hasText: 'Test slip sent.' });
    this.needsChrome = this.root.getByRole('note');
    this.buttons = this.root.getByRole('button');
  }

  /** Print after saving an order: Off / Ask / Always (F8-05). */
  autoPrintOption(label: 'Off' | 'Ask' | 'Always'): Locator {
    return this.root.getByRole('radio', { name: new RegExp(`^${label}\\b`) });
  }

  async setAutoPrint(label: 'Off' | 'Ask' | 'Always'): Promise<void> {
    await this.autoPrintOption(label).check();
  }

  /** Slip logo (F8-20): one group per business, e.g. "Grumpy's slip logo". */
  logoGroup(businessLabel: string): Locator {
    return this.root.getByRole('group', { name: `${businessLabel} slip logo` });
  }

  /** The logo exactly as it prints. */
  logoPreview(businessLabel: string): Locator {
    return this.logoGroup(businessLabel).getByRole('img');
  }

  async addLogo(businessLabel: string, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
    await this.logoGroup(businessLabel).getByTestId(/^slip-logo-input-/).setInputFiles(file);
  }

  async removeLogo(businessLabel: string): Promise<void> {
    await this.logoGroup(businessLabel).getByRole('button', { name: 'Remove logo' }).click();
  }

  async open(): Promise<void> {
    await this.nav.open('Settings');
    await this.root.scrollIntoViewIfNeeded();
  }

  async connect(): Promise<void> {
    await this.connectButton.click();
  }

  async reconnect(): Promise<void> {
    await this.reconnectButton.click();
  }

  async testPrint(): Promise<void> {
    await this.testPrintButton.click();
  }

  async forget(): Promise<void> {
    await this.forgetButton.click();
  }
}
