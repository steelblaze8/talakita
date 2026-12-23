import type { Locator, Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';
import { ProductForm, type ProductFields } from '../components/ProductForm.ts';
import type { CapturedFile } from '../utils/files.ts';

/** Products tab: list by category, add, edit, menu sharing (CSV import is in Settings → Advanced since specs/v4 F7-03). */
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
  readonly editButtons: Locator;
  /** Gone since specs/v4 F7-02. */
  readonly addFromTemplateButton: Locator;
  readonly menuFileInput: Locator;
  readonly shareMenuButton: Locator;
  readonly error: Locator;
  /** specs/v4 F13-04. */
  readonly searchBox: Locator;
  readonly noMatches: Locator;
  readonly categories: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nav = new BottomNav(page);
    this.summary = page.getByText(/on the order screen/);
    this.pricesToCheck = page.getByText(/prices? to check/);
    this.addProductButton = page.getByRole('button', { name: '+ Add product' });
    this.cancelButton = page.getByRole('button', { name: 'Cancel' }).first();
    this.productForm = new ProductForm(page);
    this.addFromTemplateButton = page.getByRole('button', { name: 'Add from template' });
    this.editButtons = page.getByRole('button', { name: /^Edit / });
    this.menuFileInput = page.getByTestId('file-input');
    this.shareMenuButton = page.getByRole('button', { name: 'Share menu' });
    this.error = page.getByRole('alert');
    this.searchBox = page.getByRole('searchbox', { name: 'Search products' });
    this.noMatches = page.getByText('No products match.');
    this.categories = page.getByRole('heading', { level: 2 });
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

  /** Any message on the screen, e.g. "Options saved." or "Menu imported: 0 new, 1 updated." */
  message(text: string): Locator {
    return this.page.getByText(text);
  }

  async open(): Promise<void> {
    await this.nav.open('Products');
  }

  async search(text: string): Promise<void> {
    await this.searchBox.fill(text);
  }

  /** All | Grumpy's | Food Stall. */
  async filterBy(label: string): Promise<void> {
    await this.page.getByRole('group', { name: 'Business filter' }).getByRole('button', { name: label, exact: true }).click();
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

  async importMenu(file: CapturedFile): Promise<void> {
    await this.menuFileInput.setInputFiles(file);
  }

  async shareMenu(): Promise<void> {
    await this.shareMenuButton.click();
  }
}
