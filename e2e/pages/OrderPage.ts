import type { Locator, Page } from '@playwright/test';
import { PrintButton } from '../components/PrintButton.ts';
import { BackupBanner } from '../components/BackupBanner.ts';
import { BottomNav } from '../components/BottomNav.ts';
import { BusinessSwitcher } from '../components/BusinessSwitcher.ts';
import { CartBar } from '../components/CartBar.ts';
import { OptionSheet } from '../components/OptionSheet.ts';
import { SaleTimeBanner } from '../components/SaleTime.ts';

export interface CustomItemInput {
  price: string;
  name?: string;
  qty?: number;
  saveToProducts?: { category: string };
}

const escape =(s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The order screen (HANDOFF §6.2): category tabs, product tiles, custom item, cart bar. */
export class OrderPage {
  readonly page: Page;
  readonly nav: BottomNav;
  readonly cart: CartBar;
  readonly business: BusinessSwitcher;
  /** The business name. */
  readonly heading: Locator;
  readonly today: Locator;
  readonly categoryTabs: Locator;
  /** Every product tile on the grid (not "+ Custom item"). */
  readonly productTiles: Locator;
  /** The menu search field (specs/v4 F2-10). */
  readonly searchBox: Locator;
  readonly noSearchResults: Locator;
  readonly customItemButton: Locator;
  readonly noProductsHint: Locator;
  readonly customItemSheet: CustomItemSheet;
  readonly optionSheet: OptionSheet;
  readonly backupBanner: BackupBanner;
  /** Dots on tiles whose price still needs checking (template products). */
  readonly priceDots: Locator;
  /** "Saved · Paid · Change ₱62.00" after saving (specs/v4 F3-07). */
  readonly savedNote: Locator;
  readonly viewSlipLink: Locator;
  /** "Ask": the big Print slip button with the save confirmation (specs/v4 F8-05). */
  readonly savedPrint: PrintButton;
  /** "Editing Ate Joy's order · ₱238.00 · Cancel" (specs/v4 F4-06). */
  readonly editBanner: Locator;
  readonly cancelEditButton: Locator;
  /** One-time first-launch tips (specs/v4 F7-06). */
  readonly tips: Locator;
  /** "Recording for Wed, Dec 9 · 6:30 PM" (specs/v4 F9-05). */
  readonly saleTimeBanner: SaleTimeBanner;
  /** "Close Dec 9 again" after a late entry into a closed day (F9-09). */
  readonly closeAgainLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nav = new BottomNav(page);
    this.cart = new CartBar(page);
    this.business = new BusinessSwitcher(page);
    this.heading = page.getByRole('heading', { level: 1 });
    this.today = page.getByTestId('today');
    this.categoryTabs = page.getByRole('tab');
    this.productTiles = page.getByTestId('product-tile');
    this.searchBox = page.getByRole('searchbox', { name: 'Search menu' });
    this.noSearchResults = page.getByText(/^Nothing on the menu matches/);
    this.customItemButton = page.getByRole('button', { name: '+ Custom item' });
    this.noProductsHint = page.getByText(/No products yet/);
    this.customItemSheet = new CustomItemSheet(page);
    this.optionSheet = new OptionSheet(page);
    this.backupBanner = new BackupBanner(page);
    this.priceDots = page.getByTestId('price-dot');
    this.savedNote = page.getByRole('status').filter({ hasText: /^Saved · / });
    this.viewSlipLink = this.savedNote.getByRole('link', { name: 'View slip' });
    this.savedPrint = new PrintButton(page);
    this.editBanner = page.getByRole('region', { name: 'Edit mode' });
    this.cancelEditButton = this.editBanner.getByRole('button', { name: 'Cancel' });
    this.tips = page.getByRole('note', { name: 'Tip' });
    this.saleTimeBanner = new SaleTimeBanner(page);
    this.closeAgainLink = page.getByRole('link', { name: /^Close .+ again$/ });
  }

  async closeAgain(): Promise<void> {
    await this.closeAgainLink.click();
    await this.page.getByRole('heading', { level: 1, name: 'Close day' }).waitFor();
  }

  tip(text: string): Locator {
    return this.tips.filter({ hasText: text });
  }

  /** "Got it" on a tip. */
  async dismissTip(text: string): Promise<void> {
    await this.tip(text).getByRole('button', { name: 'Got it' }).click();
  }

  async cancelEdit(): Promise<void> {
    await this.cancelEditButton.click();
  }

  /** The slip of the order just saved, from the confirmation. */
  async viewSlip(): Promise<void> {
    await this.viewSlipLink.click();
  }

  categoryTab(name: string): Locator {
    return this.page.getByRole('tab', { name, exact: true });
  }

  /** A product tile; its accessible name is "<name>, ₱120.00[, 2 in order]" or "<name>, from ₱89.00". */
  productTile(name: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${escape(name)}, (from )?₱`) });
  }

  /** The set-quantity sheet that a long-press on a simple product opens. */
  quantitySheet(productName: string): QuantitySheet {
    return new QuantitySheet(this.page, productName);
  }

  /** Opens the Order tab from anywhere in the app. */
  async open(): Promise<void> {
    await this.nav.open('Order');
    await this.customItemButton.waitFor();
  }

  /** Types into the menu search (empty clears it). */
  async search(query: string): Promise<void> {
    await this.searchBox.fill(query);
  }

  async chooseCategory(name: string): Promise<void> {
    await this.categoryTab(name).click();
  }

  /** One tap on a product tile (adds one, or opens the options sheet). */
  async tapProduct(name: string, times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await this.productTile(name).click();
  }

  /** Long-press that opens a sheet (set quantity, or options when a required group has no default). */
  async longPressToOpenSheet(name: string): Promise<void> {
    await this.holdUntil(name, this.page.getByRole('dialog'));
  }

  /** Long-press on a product with options whose usual choice is complete: adds one without a sheet. */
  async longPressToQuickAdd(name: string): Promise<void> {
    const before = await this.cart.summaryText();
    await this.holdUntil(name, before === null ? this.cart.reviewButton : this.cart.reviewButton.filter({ hasNotText: before }));
  }

  /** Long-press, then set the quantity in the sheet (0 removes the product from the order). */
  async setQuantity(name: string, qty: number): Promise<void> {
    await this.longPressToOpenSheet(name);
    const sheet = this.quantitySheet(name);
    await sheet.quantity.fill(String(qty));
    await (qty === 0 ? sheet.removeButton : sheet.setButton).click();
    await sheet.root.waitFor({ state: 'hidden' });
  }

  async openCustomItem(): Promise<void> {
    await this.customItemButton.click();
  }

  /** Custom item → fill → Add to order. */
  async addCustomItem(item: CustomItemInput): Promise<void> {
    await this.openCustomItem();
    await this.customItemSheet.fill(item);
    await this.customItemSheet.submit();
  }

  /**
   * Presses and holds a tile until `done` shows, the way a seller holds a
   * finger on it. hover() first scrolls the tile clear of anything on top and
   * checks it gets the pointer (a banner can push tiles under the cart bar on
   * a short screen, e.g. the 8 PM close reminder).
   */
  private async holdUntil(name: string, done: Locator): Promise<void> {
    await this.productTile(name).hover();
    await this.page.mouse.down();
    await done.waitFor();
    await this.page.mouse.up();
  }
}

export class QuantitySheet {
  readonly root: Locator;
  readonly quantity: Locator;
  readonly setButton: Locator;
  readonly removeButton: Locator;

  constructor(page: Page, productName: string) {
    this.root = page.getByRole('dialog', { name: productName });
    this.quantity = this.root.getByLabel('Quantity', { exact: true });
    this.setButton = this.root.getByRole('button', { name: 'Set quantity' });
    this.removeButton = this.root.getByRole('button', { name: 'Remove' });
  }
}

export class CustomItemSheet {
  readonly root: Locator;
  readonly price: Locator;
  readonly name: Locator;
  readonly moreButton: Locator;
  readonly saveToProducts: Locator;
  readonly category: Locator;
  readonly addButton: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('dialog', { name: 'Custom item' });
    this.price = this.root.getByLabel('Price (₱)');
    this.name = this.root.getByLabel(/^Name/);
    this.moreButton = this.root.getByRole('button', { name: 'Quantity: more' });
    this.saveToProducts = this.root.getByRole('checkbox', { name: 'Save to products' });
    this.category = this.root.getByLabel('Category');
    this.addButton = this.root.getByRole('button', { name: 'Add to order' });
    this.error = this.root.getByRole('alert');
  }

  async submit(): Promise<void> {
    await this.addButton.click();
  }

  /** Fills only what's given; `qty` taps "more" from 1. */
  async fill(item: Partial<CustomItemInput>): Promise<void> {
    if (item.price !== undefined) await this.price.fill(item.price);
    if (item.name !== undefined) await this.name.fill(item.name);
    for (let q = 1; q < (item.qty ?? 1); q++) await this.moreButton.click();
    if (item.saveToProducts) {
      await this.saveToProducts.check();
      await this.category.fill(item.saveToProducts.category);
    }
  }
}
