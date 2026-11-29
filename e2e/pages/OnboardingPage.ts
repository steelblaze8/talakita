import type { Locator, Page } from '@playwright/test';
import { ProductForm, type ProductFields } from '../components/ProductForm.ts';
import { TemplateReview } from '../components/TemplateReview.ts';
import type { CapturedFile } from '../utils/files.ts';

export interface SetupAnswers {
  business?: string;
  staff?: string;
  /** Tax radio, e.g. /8% option/. Default: 3% percentage tax. */
  tax?: RegExp;
  /** false = "No, another phone" keeps the menu. */
  mainPhone?: boolean;
}

/** First-run setup (HANDOFF §6.1): 6 steps, restore from backup, starter menus. */
export class OnboardingPage {
  readonly page: Page;
  readonly brandHeading: Locator;
  readonly categoryLabel: Locator;
  /** "by <developer>" under the app name. */
  readonly byline: Locator;
  readonly stepTitle: Locator;
  readonly businessName: Locator;
  readonly staffName: Locator;
  readonly nextButton: Locator;
  readonly backButton: Locator;
  readonly skipButton: Locator;
  readonly startBlankButton: Locator;
  readonly startSellingButton: Locator;
  readonly error: Locator;
  readonly productsAdded: Locator;
  readonly productsAddedItems: Locator;
  readonly productForm: ProductForm;
  readonly templates: TemplateReview;
  readonly restoreFileInput: Locator;
  readonly menuFileInput: Locator;

  constructor(page: Page) {
    this.page = page;
    this.brandHeading = page.getByRole('heading', { name: 'TalaKita' });
    this.categoryLabel = page.getByText('Sales Tracker');
    this.byline = page.getByText(/^by /);
    this.stepTitle = page.getByRole('heading', { level: 2 });
    this.businessName = page.getByLabel('Business name');
    this.staffName = page.getByLabel('Staff / phone name');
    this.nextButton = page.getByRole('button', { name: 'Next', exact: true });
    this.backButton = page.getByRole('button', { name: 'Back', exact: true });
    this.skipButton = page.getByRole('button', { name: 'Skip for now' });
    this.startBlankButton = page.getByRole('button', { name: 'Start blank' });
    this.startSellingButton = page.getByRole('button', { name: 'Start selling' });
    this.error = page.getByRole('alert');
    this.productsAdded = page.getByRole('list', { name: 'Products added' });
    this.productsAddedItems = this.productsAdded.getByRole('listitem');
    this.productForm = new ProductForm(page);
    this.templates = new TemplateReview(page);
    this.restoreFileInput = page.getByRole('region', { name: 'Restore from a backup' }).getByTestId('file-input');
    this.menuFileInput = page.getByTestId('file-input');
  }

  /** "Step 2 of 6". */
  stepCount(n: number): Locator {
    return this.page.getByText(`Step ${n} of 6`);
  }

  /** A row of the Products added list. */
  addedItem(name: string): Locator {
    return this.productsAddedItems.filter({ hasText: name });
  }

  taxOption(name: RegExp): Locator {
    return this.page.getByRole('radio', { name });
  }

  heading(title: 'Choose a starter menu' | 'Add your products'): Locator {
    return this.page.getByRole('heading', { level: 2, name: title });
  }

  /** A message on the products step, e.g. "Menu imported: 3 new, 0 updated." */
  notice(text: string): Locator {
    return this.page.getByText(text);
  }

  async open(): Promise<void> {
    await this.page.goto('./');
  }

  /** Types the business name and moves on with the Enter key (instead of Next). */
  async enterBusinessNameWithEnterKey(name: string): Promise<void> {
    await this.businessName.fill(name);
    await this.businessName.press('Enter');
  }

  async next(): Promise<void> {
    await this.nextButton.click();
  }

  async back(): Promise<void> {
    await this.backButton.click();
  }

  /** From a fresh phone: business, staff, tax, up to (not past) the main-phone question. */
  async answerUntilMenuQuestion(a: SetupAnswers = {}): Promise<void> {
    await this.open();
    await this.businessName.fill(a.business ?? "Aling Nena's Carinderia");
    await this.next();
    await this.staffName.fill(a.staff ?? "Ana's phone");
    await this.next();
    await this.taxOption(a.tax ?? /3% percentage tax/).check();
    await this.next();
    if (a.mainPhone === false) await this.page.getByRole('radio', { name: /No, another phone/ }).check();
  }

  /** Answers every question and stops on the products step. */
  async answerUntilProducts(a: SetupAnswers = {}): Promise<void> {
    await this.answerUntilMenuQuestion(a);
    await this.next();
    await this.stepTitle.filter({ hasText: /^(Choose a starter menu|Add your products)$/ }).waitFor();
  }

  async startBlank(): Promise<void> {
    await this.startBlankButton.click();
  }

  async addProduct(p: ProductFields): Promise<void> {
    await this.productForm.add(p);
  }

  /** From the products step: Next or Skip for now, then Start selling. */
  async finish(): Promise<void> {
    await this.page.getByRole('button', { name: /^(Next|Skip for now)$/ }).click();
    await this.startSellingButton.click();
  }

  /** The whole setup through the UI: answers, Start blank + `products` (or skip), Start selling. */
  async complete(a: SetupAnswers = {}, products: ProductFields[] = []): Promise<void> {
    await this.answerUntilProducts(a);
    if (products.length > 0) await this.startBlank();
    for (const p of products) await this.addProduct(p);
    await this.finish();
    await this.page.getByRole('heading', { level: 1, name: a.business ?? "Aling Nena's Carinderia" }).waitFor();
  }

  async restoreFrom(file: CapturedFile): Promise<void> {
    await this.restoreFileInput.setInputFiles(file);
  }

  async importMenu(file: CapturedFile): Promise<void> {
    await this.menuFileInput.setInputFiles(file);
  }
}
