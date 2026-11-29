import type { Locator, Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';
import { ProductForm, type ProductFields } from '../components/ProductForm.ts';
import { TemplateReview } from '../components/TemplateReview.ts';
import type { CapturedFile } from '../utils/files.ts';

/** Products tab: list by category, add, templates, CSV import, menu sharing. */
export class ProductsPage {
  readonly page: Page;
  readonly nav: BottomNav;
  /** "3 on the order screen" / "2 on the order screen, 1 hidden". */
  readonly summary: Locator;
  /** "3 prices to check" banner. */
  readonly pricesToCheck: Locator;
  readonly addProductButton: Locator;
  readonly cancelButton: Locator;
  readonly productForm: ProductForm;
  readonly addFromTemplateButton: Locator;
  readonly templates: TemplateReview;
  readonly editButtons: Locator;
  readonly csvInput: Locator;
  readonly csvPreview: Locator;
  readonly csvPreviewRows: Locator;
  readonly csvStatus: Locator;
  readonly updatePriceOption: Locator;
  readonly menuFileInput: Locator;
  readonly shareMenuButton: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nav = new BottomNav(page);
    this.summary = page.getByText(/on the order screen/);
    this.pricesToCheck = page.getByText(/prices? to check/);
    this.addProductButton = page.getByRole('button', { name: '+ Add product' });
    this.cancelButton = page.getByRole('button', { name: 'Cancel' }).first();
    this.productForm = new ProductForm(page);
    this.addFromTemplateButton = page.getByRole('button', { name: 'Add from template' });
    this.templates = new TemplateReview(page);
    this.editButtons = page.getByRole('button', { name: /^Edit / });
    this.csvInput = page.getByTestId('csv-file-input');
    this.csvPreview = page.getByRole('table', { name: 'CSV preview' });
    this.csvPreviewRows = this.csvPreview.getByRole('row');
    this.csvStatus = page.getByRole('region', { name: 'Import from CSV' }).getByRole('status');
    this.updatePriceOption = page.getByLabel('Update their price');
    this.menuFileInput = page.getByTestId('file-input');
    this.shareMenuButton = page.getByRole('button', { name: 'Share menu' });
    this.error = page.getByRole('alert');
  }

  /** The list of products in one category. */
  category(name: string): Locator {
    return this.page.getByRole('region', { name, exact: true });
  }

  rowsIn(category: string): Locator {
    return this.category(category).getByRole('listitem');
  }

  /** A product's row (a button that opens its editor); its text has name, price and badges. */
  productRow(name: string): Locator {
    return this.page.getByRole('button', { name: `Edit ${name}`, exact: true });
  }

  csvRow(text: string): Locator {
    return this.csvPreviewRows.filter({ hasText: text });
  }

  importCsvButton(count: number): Locator {
    return this.page.getByRole('button', { name: `Import ${count} products` });
  }

  /** Any message on the screen, e.g. "Options saved." or "Menu imported: 0 new, 1 updated." */
  message(text: string): Locator {
    return this.page.getByText(text);
  }

  async open(): Promise<void> {
    await this.nav.open('Products');
  }

  async edit(name: string): Promise<void> {
    await this.productRow(name).click();
  }

  /** + Add product → fill → Add product (the form stays open). */
  async addProduct(p: ProductFields): Promise<void> {
    await this.addProductButton.click();
    await this.productForm.add(p);
  }

  async closeForm(): Promise<void> {
    await this.cancelButton.click();
  }

  async openTemplate(templateName: string): Promise<void> {
    await this.addFromTemplateButton.click();
    await this.templates.open(templateName);
  }

  async chooseCsv(file: CapturedFile): Promise<void> {
    await this.csvInput.setInputFiles(file);
  }

  async importCsv(count: number, { updatePrices = false } = {}): Promise<void> {
    if (updatePrices) await this.updatePriceOption.check();
    await this.importCsvButton(count).click();
  }

  async importMenu(file: CapturedFile): Promise<void> {
    await this.menuFileInput.setInputFiles(file);
  }

  async shareMenu(): Promise<void> {
    await this.shareMenuButton.click();
  }
}
