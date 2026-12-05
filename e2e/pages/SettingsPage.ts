import type { Locator, Page } from '@playwright/test';
import { MenuCsvImport } from '../components/MenuCsvImport.ts';
import { BottomNav } from '../components/BottomNav.ts';
import { CloudSync } from '../components/CloudSync.ts';
import { captureFile, type CapturedFile } from '../utils/files.ts';

export interface SettingsChange {
  regime?: RegExp;
  base?: RegExp;
  staff?: string;
  business?: string;
}

/** Settings → About (HANDOFF_v3 §3.2). */
export class AboutSection {
  readonly root: Locator;
  readonly wordmark: Locator;
  readonly version: Locator;
  readonly buildDate: Locator;
  readonly copyright: Locator;
  readonly contactLinks: Locator;
  readonly emailLink: Locator;
  readonly websiteLink: Locator;
  readonly facebookLink: Locator;
  readonly privacyNote: Locator;
  readonly positioningNote: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('region', { name: 'About' });
    this.wordmark = this.root.getByTestId('about-wordmark');
    this.version = this.root.getByTestId('about-version');
    this.buildDate = this.root.getByTestId('about-build-date');
    this.copyright = this.root.getByTestId('copyright');
    this.contactLinks = this.root.getByRole('list', { name: 'Contact' }).getByRole('link');
    this.emailLink = this.root.getByRole('link', { name: /@/ });
    this.websiteLink = this.root.getByRole('listitem').filter({ hasText: /^Website:/ }).getByRole('link');
    this.facebookLink = this.root.getByRole('listitem').filter({ hasText: /^Facebook:/ }).getByRole('link');
    this.privacyNote = this.root.getByRole('note', { name: 'Privacy' });
    this.positioningNote = this.root.getByRole('note', { name: /^What .+ is$/ });
  }

  /** Text anywhere in the section, e.g. "Made by …". */
  text(value: string): Locator {
    return this.root.getByText(value);
  }
}

/** Settings tab: business + tax, backup, restore/merge, CSV exports, app version, install. */
/** The CSV buttons on Settings → Export (specs/v4 F5-09 adds the Unpaid CSV). */
export type ExportButton = 'Sales CSV' | 'Orders CSV' | 'Senior/PWD log CSV' | 'Day closes CSV' | 'Unpaid CSV (who owes now)';

export class SettingsPage {
  readonly page: Page;
  readonly nav: BottomNav;
  readonly businessName: Locator;
  readonly staffName: Locator;
  readonly saveButton: Locator;
  readonly saved: Locator;
  readonly error: Locator;
  readonly backup: Locator;
  readonly backUpNowButton: Locator;
  readonly backupStatus: Locator;
  readonly lastBackup: Locator;
  readonly restore: Locator;
  /** Settings → Advanced → Import from CSV (specs/v4 F7-03). */
  readonly csvImport: MenuCsvImport;
  readonly restoreInput: Locator;
  /** The latest restore/merge outcome (status or alert). */
  readonly restoreMessage: Locator;
  readonly exportCsv: Locator;
  readonly exportStatus: Locator;
  readonly exportPeriod: Locator;
  /** All / Grumpy's / Food Stall for the CSV files (specs/v4 F5-07). */
  readonly exportBusiness: Locator;
  readonly exportFrom: Locator;
  readonly appVersion: Locator;
  readonly checkForUpdateButton: Locator;
  readonly updateStatus: Locator;
  readonly install: Locator;
  readonly storageState: Locator;
  readonly about: AboutSection;
  readonly cloudSync: CloudSync;
  readonly businesses: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nav = new BottomNav(page);
    this.businessName = page.getByLabel('Business name');
    this.staffName = page.getByLabel('Staff / phone name');
    this.saveButton = page.getByRole('button', { name: 'Save settings' });
    this.saved = page.getByRole('status').filter({ hasText: 'Settings saved.' });
    this.error = page.getByRole('alert');
    this.backup = page.getByRole('region', { name: 'Backup' });
    this.backUpNowButton = this.backup.getByRole('button', { name: 'Back up now' });
    this.backupStatus = this.backup.getByRole('status');
    this.lastBackup = page.getByTestId('last-backup');
    this.restore = page.getByRole('region', { name: 'Restore or merge' });
    this.csvImport = new MenuCsvImport(page);
    this.restoreInput = this.restore.getByTestId('file-input');
    this.restoreMessage = this.restore.getByRole('status').or(this.restore.getByRole('alert'));
    this.exportCsv = page.getByRole('region', { name: 'Export CSV' });
    this.exportStatus = this.exportCsv.getByRole('status');
    this.exportPeriod = this.exportCsv.getByLabel('Period');
    this.exportBusiness = this.exportCsv.getByLabel('Business');
    this.exportFrom = this.exportCsv.getByLabel('From');
    this.appVersion = page.getByTestId('app-version');
    this.checkForUpdateButton = page.getByRole('button', { name: 'Check for update' });
    this.updateStatus = page.getByRole('region', { name: 'App version' }).getByRole('status');
    this.install = page.getByRole('region', { name: 'Install' });
    this.storageState = page.getByTestId('storage-state');
    this.about = new AboutSection(page);
    this.cloudSync = new CloudSync(page);
    this.businesses = page.getByRole('region', { name: 'Businesses' });
  }

  /** One business's form in Settings → Businesses (specs/v4 F1-07). */
  businessForm(label: string): Locator {
    return this.businesses.getByRole('form', { name: `Business: ${label}` });
  }

  /** Changes a business's label (and colour, as #rrggbb) and saves. */
  async renameBusiness(label: string, next: { label?: string; color?: string }): Promise<void> {
    const form = this.businessForm(label);
    if (next.color) await form.getByLabel('Colour').fill(next.color);
    if (next.label) await form.getByLabel('Label', { exact: true }).fill(next.label);
    await form.getByRole('button', { name: `Save ${label}` }).click();
  }

  /** A tax radio, e.g. /8% option/ or /^Net/. */
  option(name: RegExp): Locator {
    return this.page.getByRole('radio', { name });
  }

  exportButton(name: ExportButton): Locator {
    return this.exportCsv.getByRole('button', { name });
  }

  async open(): Promise<void> {
    await this.nav.open('Settings');
  }

  /** Opens Settings, changes what's given, saves, waits for "Settings saved." (or an error). */
  async change(c: SettingsChange): Promise<void> {
    await this.open();
    if (c.regime) await this.option(c.regime).check();
    if (c.base) await this.option(c.base).check();
    if (c.staff !== undefined) await this.staffName.fill(c.staff);
    if (c.business !== undefined) await this.businessName.fill(c.business);
    await this.saveButton.click();
    await this.saved.or(this.error).waitFor();
  }

  /** Back up now; returns the file and waits for the backup status. */
  async backUp(browserName: string): Promise<CapturedFile> {
    await this.open();
    const file = await captureFile(this.page, browserName, () => this.backUpNowButton.click());
    await this.backupStatus.waitFor();
    return file;
  }

  /** Imports a file under Restore or merge and returns the message it shows. */
  async mergeIn(file: CapturedFile): Promise<string> {
    await this.open();
    const previous = (await this.restoreMessage.count()) ? await this.restoreMessage.textContent() : null;
    await this.restoreInput.setInputFiles(file);
    await (previous === null ? this.restoreMessage : this.restoreMessage.filter({ hasNotText: previous })).waitFor();
    return (await this.restoreMessage.textContent()) ?? '';
  }

  async exportFile(name: Parameters<SettingsPage['exportButton']>[0], browserName: string): Promise<CapturedFile> {
    return captureFile(this.page, browserName, () => this.exportButton(name).click());
  }

  async chooseExportBusiness(label: string): Promise<void> {
    await this.exportBusiness.selectOption({ label });
  }

  async chooseExportPeriod(value: 'custom' | string): Promise<void> {
    await this.exportPeriod.selectOption(value);
  }

  async checkForUpdate(): Promise<void> {
    await this.checkForUpdateButton.click();
  }
}
