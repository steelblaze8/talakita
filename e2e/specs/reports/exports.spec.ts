/**
 * CSV files and report tables per business (specs/v4 F5-07..09): business,
 * customer and payment columns, a business choice for the files, the Unpaid
 * CSV, and a Business column in Sales by option and the Senior/PWD log.
 * Real menus; the clock is fixed at noon in Manila.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import type { OrderSpec } from '../../data/builders.ts';
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import { csvLines } from '../../utils/files.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-05', '12:00');
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const day = (p: ProductByName): OrderSpec[] => [
  { lines: [{ product: p('Okinawa'), options: ['500mL'] }], at: ago(3) },
  { lines: [{ product: p('Beef Tapa'), discount: 'senior' }], customer: 'Ate Joy', payLater: true, at: ago(2) },
  { lines: [{ product: p('Lemon'), options: ['Flavored'] }], at: ago(1) },
];

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

test('[F5-07][F5-08] the orders CSV has business, customer and payment columns, and a business choice narrows the files', { tag: '@regression' }, async ({ seedApp, app, browserName }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: day });
  const settings = app.settings;
  await settings.open();

  const all = csvLines(await settings.exportFile('Orders CSV', browserName)).lines;
  expect(all[0]).toBe('order_id,date,business,staff,gross,discount,net,voided,void_reason,customer,payment_status,paid_at,entered_at,payment_group_id,payment_method,note');
  expect(all).toHaveLength(4);
  expect(all.find((l) => l.includes('Ate Joy'))).toMatch(/,Grumpy's,.*,Ate Joy,unpaid,,,,,$/);

  await settings.chooseExportBusiness("Grumpy's");
  const file = await settings.exportFile('Sales CSV', browserName);
  expect(file.name).toMatch(/^talakita-sales-grumpys-\d{4}-Q[1-4]\.csv$/);
  const sales = csvLines(file).lines;
  expect(sales[0]).toContain(',date,business,staff,');
  expect(sales.slice(1).every((l) => l.includes(",Grumpy's,"))).toBe(true);
  expect(sales).toHaveLength(3); // Okinawa and Beef Tapa; not the stall's Lemon
});

test('[F5-09] the Unpaid CSV lists who owes now: customer, business, created_at, items, amount', { tag: '@regression' }, async ({ seedApp, app, browserName }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: day });
  await app.settings.open();
  const file = await app.settings.exportFile('Unpaid CSV (who owes now)', browserName);
  expect(file.name).toBe('talakita-unpaid-2026-12-05.csv');
  const { lines } = csvLines(file);
  expect(lines[0]).toBe('order_id,customer,business,created_at,items,amount');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toMatch(/,Ate Joy,Grumpy's,2026-12-05 10:00,Beef Tapa ×1,87\.20$/);
});

test('[F5-07] under All, Sales by option and the Senior/PWD log say whose sales they are', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: day });
  await app.reports.open();
  await expect(app.reports.optionTable('Size')).toContainText("Grumpy's");
  await expect(app.reports.optionTable('Flavor')).toContainText('Food Stall');
  await expect(app.reports.seniorPwdLogRow(1)).toContainText("Grumpy's");

  await app.reports.filterBy('Food Stall');
  await expect(app.reports.optionTable('Size')).toHaveCount(0);
  await expect(app.reports.seniorPwdLog).toHaveCount(0);
});
