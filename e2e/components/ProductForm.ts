import type { Locator, Page } from '@playwright/test';

export interface ProductFields {
  name: string;
  /** Pesos as typed, e.g. "120" or "10.03". */
  price: string;
  category?: string;
}

/** The "Add product" form (setup's products step and Products → + Add product). */
export class ProductForm {
  readonly page: Page;
  readonly name: Locator;
  readonly price: Locator;
  readonly category: Locator;
  readonly addButton: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    this.page = page;
    this.name = page.getByLabel('Product name');
    this.price = page.getByLabel('Price (₱)');
    this.category = page.getByLabel('Category');
    this.addButton = page.getByRole('button', { name: 'Add product', exact: true });
    this.error = page.getByRole('alert');
  }

  async fill(p: Partial<ProductFields>): Promise<void> {
    if (p.name !== undefined) await this.name.fill(p.name);
    if (p.price !== undefined) await this.price.fill(p.price);
    if (p.category !== undefined) await this.category.fill(p.category);
  }

  async submit(): Promise<void> {
    await this.addButton.click();
  }

  /** Fills, adds, and waits until the product shows in the list. */
  async add(p: ProductFields): Promise<void> {
    await this.fill(p);
    await this.submit();
    await this.page.getByRole('listitem').filter({ hasText: p.name }).first().waitFor();
  }
}
