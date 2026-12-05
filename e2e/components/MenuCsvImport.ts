import type { Locator, Page } from '@playwright/test';
import type { CapturedFile } from '../utils/files.ts';

/** Import from CSV, in Settings → Advanced since specs/v4 F7-03: preview, then import the valid rows. */
export class MenuCsvImport {
  readonly page: Page;
  readonly root: Locator;
  readonly input: Locator;
  readonly preview: Locator;
  readonly previewRows: Locator;
  readonly status: Locator;
  readonly updatePriceOption: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('region', { name: 'Advanced' });
    this.input = this.root.getByTestId('csv-file-input');
    this.preview = this.root.getByRole('table', { name: 'CSV preview' });
    this.previewRows = this.preview.getByRole('row');
    this.status = this.root.getByRole('region', { name: 'Import from CSV' }).getByRole('status');
    this.updatePriceOption = this.root.getByLabel('Update their price');
    this.error = this.root.getByRole('alert');
  }

  row(text: string): Locator {
    return this.previewRows.filter({ hasText: text });
  }

  importButton(count: number): Locator {
    return this.root.getByRole('button', { name: `Import ${count} products` });
  }

  /** A message in the section, e.g. "Imported: 2 added, 1 updated." */
  message(text: string): Locator {
    return this.root.getByText(text);
  }

  async choose(file: CapturedFile): Promise<void> {
    await this.input.setInputFiles(file);
  }

  async import(count: number, { updatePrices = false } = {}): Promise<void> {
    if (updatePrices) await this.updatePriceOption.check();
    await this.importButton(count).click();
  }
}
