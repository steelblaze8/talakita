import type { Locator, Page } from '@playwright/test';
import type { OptionGroupSpec } from '../data/builders.ts';

/** One product opened for editing on the Products tab, including its option groups (HANDOFF_v2 §2). */
export class ProductEditorPage {
  readonly page: Page;
  readonly productName: string;
  readonly form: Locator;
  readonly name: Locator;
  readonly price: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly hideButton: Locator;
  readonly showButton: Locator;
  readonly moveUpButton: Locator;
  readonly moveDownButton: Locator;
  readonly priceIsCorrectButton: Locator;
  readonly addOptionGroupButton: Locator;
  readonly saveOptionsButton: Locator;
  readonly optionsSaved: Locator;
  /** "Price: ₱89.00 – ₱129.00". */
  readonly priceRange: Locator;

  constructor(page: Page, productName: string) {
    this.page = page;
    this.productName = productName;
    this.form = page.getByRole('listitem', { name: `Editing ${productName}` });
    this.name = this.form.getByLabel('Product name');
    this.price = this.form.getByLabel(/^Price at .+ \(₱\)$/).first();
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel' }).first();
    this.hideButton = page.getByRole('button', { name: 'Hide from order screen' });
    this.showButton = page.getByRole('button', { name: 'Show on order screen' });
    this.moveUpButton = page.getByRole('button', { name: `Move ${productName} up` });
    this.moveDownButton = page.getByRole('button', { name: `Move ${productName} down` });
    this.priceIsCorrectButton = page.getByRole('button', { name: 'Price is correct' });
    this.addOptionGroupButton = page.getByRole('button', { name: '+ Add option group' });
    this.saveOptionsButton = page.getByRole('button', { name: 'Save options' });
    this.optionsSaved = page.getByText('Options saved.');
    this.priceRange = page.getByTestId('price-range');
  }

  group(name: string): Locator {
    return this.page.getByRole('group', { name: `Option group ${name}` });
  }

  /** The n-th (0-based) option's "+ Price" field in a group. */
  optionPrice(group: string, index: number): Locator {
    return this.group(group).getByLabel('+ Price (₱)').nth(index);
  }

  optionDefault(group: string, index: number): Locator {
    return this.group(group).getByLabel('Default').nth(index);
  }

  async rename(name: string): Promise<void> {
    await this.name.fill(name);
  }

  /** "Sold at Food Stall?" in this product's editor (specs/v4 F2-08, F2-11). */
  soldAt(label: string): Locator {
    return this.form.getByRole('checkbox', { name: `Sold at ${label}?` });
  }

  priceAt(label: string): Locator {
    return this.form.getByLabel(`Price at ${label} (₱)`, { exact: true });
  }

  async setPrice(pesos: string): Promise<void> {
    await this.price.fill(pesos);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
  }

  async hide(): Promise<void> {
    await this.hideButton.click();
  }

  async show(): Promise<void> {
    await this.showButton.click();
  }

  async moveDown(): Promise<void> {
    await this.moveDownButton.click();
  }

  async confirmPrice(): Promise<void> {
    await this.priceIsCorrectButton.click();
  }

  /** + Add option group, filled in from a spec (prices in pesos). */
  async addOptionGroup(g: OptionGroupSpec): Promise<void> {
    await this.addOptionGroupButton.click();
    const group = this.page.getByRole('group', { name: /^Option group/ }).last();
    await group.getByLabel('Group name').fill(g.name);
    if (g.multi) await group.getByRole('radio', { name: 'Choose several' }).click();
    if (g.required) await group.getByLabel(/^Required/).check();
    for (const [i, o] of g.options.entries()) {
      await group.getByRole('button', { name: /^\+ Add option to/ }).click();
      await group.getByLabel('Option', { exact: true }).nth(i).fill(o.name);
      if (o.price) await group.getByLabel('+ Price (₱)').nth(i).fill(String(o.price));
      if (o.isDefault) await group.getByLabel('Default').nth(i).check();
    }
  }

  async setOptionPrice(group: string, index: number, pesos: string): Promise<void> {
    await this.optionPrice(group, index).fill(pesos);
  }

  async makeDefault(group: string, index: number): Promise<void> {
    await this.optionDefault(group, index).check();
  }

  async hideOption(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `Hide ${name}` }).click();
  }

  /** Save options and wait for "Options saved." */
  async saveOptions(): Promise<void> {
    await this.saveOptionsButton.click();
    await this.optionsSaved.waitFor();
  }
}
