/**
 * The one `test` / `expect` every spec imports (HANDOFF_v3 §1.3).
 *
 * Page objects:   app (every screen), orderPage, reviewPage, slipPage, unpaidPage, productsPage
 * Preconditions:  onboardedApp (setup done, no products), seededMenu (setup + MENU),
 *                 withOrders(n), seedApp({...}), manilaClock(date),
 *                 phoneA / phoneB (two separate phones; seed them with seedPhone),
 *                 fakeSync(phone?) (Cloud sync screens without a server; every phone
 *                 of a test shares one fakeCloud, so two phones can sync)
 *                 fakePrinter (a pretend PT-210 behind navigator.bluetooth; install() before anything loads the app)
 * Options:        test.use({ appSettings: aSettings({...}) }); other menus: seedApp({ menu: [...] })
 *                 (not a menu option: Playwright reads an array passed to test.use as [value, options])
 *
 * Every phone gets file sharing prepared (download on Android, fake share sheet
 * on iPhone). Every test must be tagged @smoke or @regression; untagged tests fail.
 */
import { test as base, expect as baseExpect, type Browser, type Page } from '@playwright/test';
import { SLIP_FOOTER } from '../../src/copy.ts';
import type { DayClose, Product, Settings } from '../../src/domain/index.ts';
import { aMenu, aSettings, anOrder, MENU, ordersSeed, type OrderSpec, type ProductSpec } from '../data/builders.ts';
import { App } from '../pages/App.ts';
import type { ReviewPage } from '../pages/ReviewPage.ts';
import type { OrderPage } from '../pages/OrderPage.ts';
import type { ProductsPage } from '../pages/ProductsPage.ts';
import type { SlipPage } from '../pages/SlipPage.ts';
import type { UnpaidPage } from '../pages/UnpaidPage.ts';
import { BASE_URL, PHONES, isPhoneName } from '../utils/devices.ts';
import { prepareFileSharing } from '../utils/files.ts';
import { chooserCalls, installFakeBluetooth, printedText, setFakePrinter, type FakePrinterOptions } from '../utils/fakeBluetooth.ts';
import { seedDatabase } from '../utils/idb.ts';
import { businessesFor } from '../data/businesses.ts';
import { FakeCloud } from '../../src/sync/fake.ts';
import { FAKE_CLOUD_BINDING, FAKE_SYNC_FLAG } from '../../src/sync/flags.ts';

/** @sync-live: the real Dexie Cloud service (playwright.live.config.ts), never in CI. */
export const TAGS = ['@smoke', '@regression', '@sync-live'] as const;

/** Looks up a seeded product by name (throws if it isn't on the menu). */
export type ProductByName = (name: string) => Product;

export interface SeedSpec {
  /** Merged over the `appSettings` default. */
  settings?: Partial<Settings>;
  /** Menu specs (default: MENU). Ignored when `products` is given. */
  menu?: readonly ProductSpec[];
  /** Ready-made products, e.g. fromTemplate(...). */
  products?: Product[];
  /** Saved orders, oldest first. Each gets this phone's device id and staff name, a second apart, unless set. */
  orders?: (product: ProductByName) => OrderSpec[];
  dayCloses?: DayClose[];
  meta?: Record<string, string>;
  /** The business the app opens on (specs/v4 F1-04); default: the first with a menu (the Food Stall for test menus). */
  business?: string;
}

/** Writes `spec` into a phone's database and opens the order screen. */
export async function seedPhone(app: App, spec: SeedSpec, defaults: { settings: Settings; menu: readonly ProductSpec[] }): Promise<OrderPage> {
  const settings = { ...defaults.settings, ...spec.settings };
  const products = spec.products ?? aMenu(spec.menu ?? defaults.menu);
  const product: ProductByName = (name) => {
    const p = products.find((x) => x.name === name);
    if (!p) throw new Error(`no product "${name}" in the seeded menu`);
    return p;
  };
  const specs = spec.orders?.(product) ?? [];
  const start = Date.now() - specs.length * 1000;
  const built = specs.map((o, i) =>
    anOrder({ deviceId: settings.deviceId, staffName: settings.staffName, at: new Date(start + i * 1000), ...o }),
  );
  await seedDatabase(app.page, {
    settings,
    products,
    businesses: businessesFor(products),
    ...(spec.business ? { lastBusinessId: spec.business } : {}),
    ...ordersSeed(built),
    ...(spec.dayCloses ? { dayCloses: spec.dayCloses } : {}),
    ...(spec.meta ? { meta: spec.meta } : {}),
  });
  await app.order.customItemButton.waitFor();
  return app.order;
}

interface Options {
  appSettings: Settings;
}

interface Fixtures {
  app: App;
  orderPage: OrderPage;
  reviewPage: ReviewPage;
  slipPage: SlipPage;
  unpaidPage: UnpaidPage;
  productsPage: ProductsPage;
  /** Setup finished, no products, on the order screen. */
  onboardedApp: OrderPage;
  /** Setup finished with MENU (Pancit, Lomi, Iced tea), on the order screen. */
  seededMenu: OrderPage;
  /** Setup + MENU + `n` saved orders of one of the first product; on the order screen. */
  withOrders: (n: number) => Promise<OrderPage>;
  /** Setup + whatever the spec says; on the order screen. */
  seedApp: (spec?: SeedSpec) => Promise<OrderPage>;
  /** Freezes the clock at a Manila time (see utils/manila). Call before anything loads the app. */
  manilaClock: (at: Date) => Promise<void>;
  /** Two separate phones (own storage), each emulating this project's device. */
  phoneA: App;
  phoneB: App;
  /** seedPhone with this test's defaults, for phoneA/phoneB. */
  seedOn: (phone: App, spec?: SeedSpec) => Promise<OrderPage>;
  /** Cloud sync screens backed by the in-memory FakeAdapter (code '123456'). Call before anything loads the app. */
  /** The test's pretend cloud, shared by every phone that called fakeSync. */
  fakeCloud: FakeCloud;
  /** Cloud sync backed by fakeCloud (code '123456') on `phone` (default: this test's page). Call before anything loads the app. */
  fakeSync: (phone?: App) => Promise<void>;
  /** A pretend PT-210 behind navigator.bluetooth (specs/v4 F8-18). */
  fakePrinter: FakePrinterFixture;
  _requireTag: void;
}

export interface FakePrinterFixture {
  /** Call before anything loads the app. */
  install: (opts?: FakePrinterOptions) => Promise<void>;
  /** Everything the printer received, as text (commands included). */
  printed: () => Promise<string>;
  /** How many times Chrome's device chooser opened. */
  chooserCalls: () => Promise<number>;
  set: (change: { failWrites?: boolean; hangWrites?: boolean; cancelChooser?: boolean; powerOff?: boolean }) => Promise<void>;
}

async function newPhone(browser: Browser, projectName: string, browserName: string, baseURL = BASE_URL) {
  const device = isPhoneName(projectName) ? PHONES[projectName] : {};
  const context = await browser.newContext({ ...device, baseURL, serviceWorkers: 'allow' });
  const page = await context.newPage();
  await prepareFileSharing(page, browserName);
  return { context, app: new App(page, browserName) };
}

export const test = base.extend<Options & Fixtures>({
  appSettings: [aSettings(), { option: true }],

  _requireTag: [
    async ({}, use, testInfo) => {
      const tags = testInfo.tags.filter((t) => (TAGS as readonly string[]).includes(t));
      if (tags.length !== 1) throw new Error(`Tag this test with exactly one of ${TAGS.join(' / ')} (has: ${testInfo.tags.join(', ') || 'none'}).`);
      await use();
    },
    { auto: true },
  ],

  app: async ({ page, browserName }, use) => {
    await prepareFileSharing(page, browserName);
    await use(new App(page, browserName));
  },
  orderPage: async ({ app }, use) => use(app.order),
  reviewPage: async ({ app }, use) => use(app.review),
  slipPage: async ({ app }, use) => use(app.slip),
  unpaidPage: async ({ app }, use) => use(app.unpaid),
  productsPage: async ({ app }, use) => use(app.products),

  seedApp: async ({ app, appSettings }, use) => {
    await use((spec = {}) => seedPhone(app, spec, { settings: appSettings, menu: MENU }));
  },
  onboardedApp: async ({ seedApp }, use) => use(await seedApp({ menu: [] })),
  seededMenu: async ({ seedApp }, use) => use(await seedApp()),
  withOrders: async ({ seedApp }, use) => {
    await use((n) => {
      const first = aMenu(MENU)[0];
      if (!first) throw new Error('withOrders needs a menu');
      return seedApp({ orders: () => Array.from({ length: n }, () => ({ lines: [{ product: first }] })) });
    });
  },

  fakeCloud: async ({}, use) => {
    await use(new FakeCloud());
  },
  fakeSync: async ({ page, fakeCloud }, use) => {
    await use(async (phone) => {
      const target = phone?.page ?? page;
      await target.addInitScript((flag) => {
        (globalThis as Record<string, unknown>)[flag] = true;
      }, FAKE_SYNC_FLAG);
      await target.exposeFunction(FAKE_CLOUD_BINDING, (method: string, args: unknown[]) => {
        const fn = (fakeCloud as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method];
        if (typeof fn !== 'function') throw new Error(`unknown fake cloud call ${method}`);
        return fn.apply(fakeCloud, args);
      });
    });
  },

  fakePrinter: async ({ page }, use) => {
    await use({
      install: (opts) => installFakeBluetooth(page, opts),
      printed: () => printedText(page),
      chooserCalls: () => chooserCalls(page),
      set: (change) => setFakePrinter(page, change),
    });
  },

  manilaClock: async ({ page }, use) => {
    await use((at) => page.clock.setFixedTime(at));
  },

  phoneA: async ({ browser, browserName }, use, testInfo) => {
    const phone = await newPhone(browser, testInfo.project.name, browserName, testInfo.project.use.baseURL);
    await use(phone.app);
    await phone.context.close();
  },
  phoneB: async ({ browser, browserName }, use, testInfo) => {
    const phone = await newPhone(browser, testInfo.project.name, browserName, testInfo.project.use.baseURL);
    await use(phone.app);
    await phone.context.close();
  },
  seedOn: async ({ appSettings }, use) => {
    await use((phone, spec = {}) => seedPhone(phone, spec, { settings: appSettings, menu: MENU }));
  },
});

/** Banned UI words (HANDOFF §1). The mandatory slip footer is the one allowed mention. */
const BANNED = [/\bPOS\b/, /receipt|resibo|invoice|cash register/i];

export const expect = baseExpect.extend({
  /** expect(page).toHaveNoBannedWords(): no "POS", "receipt", "invoice"… anywhere on screen. */
  async toHaveNoBannedWords(page: Page) {
    const text = (await page.locator('body').innerText()).replaceAll(SLIP_FOOTER, '');
    const hit = BANNED.map((re) => text.match(re)?.[0]).find(Boolean);
    return {
      pass: !hit,
      name: 'toHaveNoBannedWords',
      message: () => (hit ? `found banned word "${hit}" on screen` : 'expected a banned word on screen'),
    };
  },
});
