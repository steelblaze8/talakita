import type { Page } from '@playwright/test';
import { BottomNav } from '../components/BottomNav.ts';
import { SyncChip } from '../components/SyncChip.ts';
import { Toast } from '../components/Toast.ts';
import { WaitingSlips } from '../components/WaitingSlips.ts';
import { AppShellPage } from './AppShellPage.ts';
import { ReviewPage } from './ReviewPage.ts';
import { DayClosePage } from './DayClosePage.ts';
import { HistoryPage } from './HistoryPage.ts';
import { OrderPage } from './OrderPage.ts';
import { PrinterSettingsPage } from './PrinterSettingsPage.ts';
import { ProductEditorPage } from './ProductEditorPage.ts';
import { ProductsPage } from './ProductsPage.ts';
import { ReportsPage } from './ReportsPage.ts';
import { SettingsPage } from './SettingsPage.ts';
import { SlipPage } from './SlipPage.ts';
import { UnpaidPage } from './UnpaidPage.ts';

/** A product to tap: its name, or name + the category tab it's on. */
export type SaleItem = string | { name: string; category: string };

/** Every screen of the app on one phone. */
export class App {
  readonly page: Page;
  readonly browserName: string;
  readonly shell: AppShellPage;
  readonly nav: BottomNav;
  readonly toast: Toast;
  readonly order: OrderPage;
  readonly review: ReviewPage;
  readonly slip: SlipPage;
  readonly unpaid: UnpaidPage;
  readonly history: HistoryPage;
  readonly reports: ReportsPage;
  readonly dayClose: DayClosePage;
  readonly products: ProductsPage;
  readonly settings: SettingsPage;
  /** Settings → Printer (specs/v4 F8). */
  readonly printerSettings: PrinterSettingsPage;
  readonly syncChip: SyncChip;
  /** "N slips waiting" (specs/v4 F8-10). */
  readonly waitingSlips: WaitingSlips;

  constructor(page: Page, browserName: string) {
    this.page = page;
    this.browserName = browserName;
    this.shell = new AppShellPage(page);
    this.nav = new BottomNav(page);
    this.toast = new Toast(page);
    this.order = new OrderPage(page);
    this.review = new ReviewPage(page);
    this.slip = new SlipPage(page);
    this.unpaid = new UnpaidPage(page);
    this.history = new HistoryPage(page);
    this.reports = new ReportsPage(page);
    this.dayClose = new DayClosePage(page);
    this.products = new ProductsPage(page);
    this.settings = new SettingsPage(page);
    this.printerSettings = new PrinterSettingsPage(page);
    this.syncChip = new SyncChip(page);
    this.waitingSlips = new WaitingSlips(page);
  }

  /** The editor of one product (open it with products.edit(name)). */
  editor(productName: string): ProductEditorPage {
    return new ProductEditorPage(this.page, productName);
  }

  /** Turns this phone's connection off or on (airplane mode). */
  async setOnline(online: boolean): Promise<void> {
    await this.page.context().setOffline(!online);
  }

  /** Order tab → tap each item → Review → Paid → Done; with `stayOnSlip`, then View slip. */
  async recordSale(items: SaleItem[], { stayOnSlip = false } = {}): Promise<void> {
    await this.order.open();
    for (const item of items) {
      if (typeof item !== 'string') await this.order.chooseCategory(item.category);
      await this.order.tapProduct(typeof item === 'string' ? item : item.name);
    }
    await this.order.cart.review();
    await this.review.save();
    await this.order.savedNote.waitFor();
    if (stayOnSlip) {
      await this.order.viewSlip();
      await this.slip.slip.waitFor();
    }
  }

  /** History → open the order at `index` of the newest day → void it with `reason`. */
  async voidOrderAt(index: number, reason: string): Promise<void> {
    await this.history.open();
    await this.history.openOrderAt(index);
    await this.slip.voidOrder(reason);
  }

  /** Reports → Close day. */
  async openCloseDay(): Promise<void> {
    await this.reports.open();
    await this.reports.openCloseDay();
  }
}
