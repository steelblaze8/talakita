/**
 * Late entries (specs/v4 F9): recording a sale for an earlier time from
 * Review, the banner, and saving into a day this phone already closed.
 * Real menus; the clock is fixed at Thu, Dec 10, 9:14 AM in Manila.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { aDayClose } from '../../data/builders.ts';
import { expect, test } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-10', '09:14');
const TODAY = '2026-12-10';
const DEC9 = '2026-12-09';

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

test('[F9-01][F9-05] a sale recorded for yesterday shows the banner, lands on that day, and the next sale is back to now', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  const review = app.review;
  await expect(review.saleTimeButton).toHaveText('Now ›'); // a normal sale needs no extra tap
  await expect(review.saleTimeBanner.root).toHaveCount(0);

  await review.openSaleTime();
  const sheet = review.saleTimeSheet;
  await expect(sheet.time).toHaveValue('09:14'); // today: the current time
  await sheet.chooseYesterday();
  await expect(sheet.day).toHaveValue(DEC9);
  await expect(sheet.time).toHaveValue('12:00'); // a past day: 12:00 PM
  await sheet.setTime('18:30');
  await sheet.use();

  await expect(review.saleTimeButton).toHaveText('Wed, Dec 9 · 6:30 PM ›');
  await expect(review.saleTimeBanner.root).toContainText('Recording for Wed, Dec 9 · 6:30 PM');
  await app.order.open();
  await expect(app.order.saleTimeBanner.root).toContainText('Recording for Wed, Dec 9 · 6:30 PM');
  await app.order.cart.review();

  await review.payCash('109');
  await expect(app.order.savedNote).toContainText('Saved · Paid');
  await expect(app.order.saleTimeBanner.root).toHaveCount(0);
  await expect(app.order.closeAgainLink).toHaveCount(0); // Dec 9 wasn't closed

  await app.order.tapProduct('Chicken Tocino');
  await app.order.cart.review();
  await expect(review.saleTimeButton).toHaveText('Now ›');
  await review.save();

  await app.history.open();
  await expect(app.history.day(DEC9)).toContainText('₱109.00');
  await expect(app.history.day(TODAY)).toContainText('₱79.00');
  await expect(app.history.day(TODAY)).not.toContainText('₱109.00');
});

test('[F9-05] Back to now and clearing the cart drop the sale time', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  await app.review.recordFor(DEC9, '18:30');
  await app.review.saleTimeBanner.backToNow();
  await expect(app.review.saleTimeBanner.root).toHaveCount(0);
  await expect(app.review.saleTimeButton).toHaveText('Now ›');

  await app.review.recordFor(DEC9, '18:30');
  await app.review.remove('Beef Tapa');
  await app.order.open();
  await expect(app.order.saleTimeBanner.root).toHaveCount(0);
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  await expect(app.review.saleTimeButton).toHaveText('Now ›');
});

test('[F9-01][F9-02] the sheet offers today and 14 days back, and refuses a time later than now', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  await app.review.openSaleTime();
  const sheet = app.review.saleTimeSheet;
  await expect(sheet.dayOptions).toHaveCount(15);
  await expect(sheet.dayOptions.first()).toHaveText('Today');
  await expect(sheet.dayOptions.last()).toHaveText('Thu, Nov 26'); // nothing before Nov 26

  await sheet.setTime('10:00');
  await expect(sheet.error).toHaveText('Sale time can’t be in the future');
  await expect(sheet.useButton).toBeDisabled();
  await sheet.setTime('08:00'); // "I forgot the 8 AM order"
  await expect(sheet.error).toHaveCount(0);
  await sheet.use();
  await expect(app.review.saleTimeButton).toHaveText('Thu, Dec 10 · 8:00 AM ›');
});

test('[F9-08][F9-09] a late sale into a closed day warns, offers Close again, and Reports flag it until re-closed', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({
    products: REAL_MENU,
    business: 'grumpys',
    dayCloses: [aDayClose({ businessDate: DEC9, business: 'grumpys', starting: 0, expectedSales: 0, counted: 0 })],
  });
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  await app.review.recordFor(DEC9, '18:30');

  // Cancel keeps the order on Review, unsaved.
  await app.review.save();
  const warning = app.review.closedDayWarning;
  await expect(warning.root).toContainText("Dec 9 is already closed for Grumpy's.");
  await expect(warning.root).toContainText('This sale will change its expected cash.');
  await warning.cancel();
  await expect(warning.root).toHaveCount(0);
  await expect(app.review.saleTimeBanner.root).toBeVisible();

  await app.review.save();
  await warning.saveAnyway();
  await expect(app.order.savedNote).toContainText('Saved · Paid');
  await expect(app.order.closeAgainLink).toHaveText('Close Dec 9 again');

  await app.reports.open();
  await app.reports.pickDate(DEC9);
  await expect(app.reports.dayCloseStatus).toContainText('Closed before 1 late sale');

  await app.order.open();
  await app.order.closeAgain();
  const close = app.dayClose;
  await expect(close.date).toHaveValue(DEC9);
  await expect(close.cashBox("Grumpy's")).toHaveAttribute('aria-pressed', 'true');
  await expect(close.expectedSales).toHaveText('₱109.00');
  await close.closeWithTotal('109');
  await expect(close.currentClose).toContainText('Balanced');
  await expect(close.historyRow(1)).toContainText('Re-closed');

  await app.reports.open();
  await app.reports.pickDate(DEC9);
  await expect(app.reports.dayCloseStatus).not.toContainText('late sale');
});

test('[F9-08] a sale made now never warns about a closed day', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({
    products: REAL_MENU,
    business: 'grumpys',
    dayCloses: [aDayClose({ businessDate: TODAY, business: 'grumpys', starting: 0, expectedSales: 0, counted: 0 })],
  });
  await app.order.tapProduct('Beef Tapa');
  await app.order.cart.review();
  await app.review.save();
  await expect(app.order.savedNote).toContainText('Saved · Paid');
  await expect(app.order.closeAgainLink).toHaveCount(0);
});
