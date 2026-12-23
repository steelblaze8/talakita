import { describe, expect, it } from 'vitest';
import { productSales, salesSeries } from './productSales.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const range = { fromKey: '2026-04-10', toKey: '2026-04-10' };
const at = (h: number) => `2026-04-10T${String(h).padStart(2, '0')}:00:00.000Z`; // Manila = +8
const item = (orderId: string, productId: string | undefined, productName: string, qty: number, price: number, extra = {}) =>
  makeItem({ orderId, ...(productId ? { productId } : {}), productName, qty, unitPriceCentavos: price, lineTotalCentavos: price * qty, ...extra });

const orders = [
  makeOrder({ id: 'a', businessId: 'grumpys', createdAt: at(1) }),
  makeOrder({ id: 'b', businessId: 'stall', createdAt: at(2) }),
  makeOrder({ id: 'v', businessId: 'stall', createdAt: at(3), voided: true }),
  makeOrder({ id: 'old', createdAt: '2026-04-01T01:00:00.000Z' }),
];
const items = [
  item('a', 'tapa', 'Tapa', 1, 10_900),
  item('a', 'tea', 'Tea', 3, 2000, { discountCentavos: 400 }),
  item('b', 'tapa', 'Beef Tapa', 1, 10_900),
  item('b', undefined, 'Custom item', 1, 500),
  item('a', undefined, 'custom item', 1, 500),
  item('a', 'tea', 'Tea', 9, 2000, { removed: true }),
  item('v', 'tapa', 'Beef Tapa', 9, 10_900),
  item('old', 'tapa', 'Beef Tapa', 9, 10_900),
];

describe('best sellers', () => {
  it('[F12-01] one row per product under its latest name; voided, removed and other days left out', () => {
    expect(productSales(orders, items, range).map((r) => [r.name, r.qty, r.netCentavos])).toEqual([
      ['Tea', 3, 5600],
      ['Beef Tapa', 2, 21_800],
      ['Custom item', 2, 1000],
    ]);
  });

  it('[F12-02] ranked by sales instead', () => {
    expect(productSales(orders, items, range, { rank: 'sales' }).map((r) => r.name)).toEqual(['Beef Tapa', 'Tea', 'Custom item']);
  });

  it('[F12-03] split per business', () => {
    const tapa = productSales(orders, items, range, { byBusiness: true }).filter((r) => /Tapa/.test(r.name));
    expect(tapa.map((r) => [r.businessId, r.name, r.qty]).sort()).toEqual([['grumpys', 'Tapa', 1], ['stall', 'Beef Tapa', 1]]);
  });
});

describe('the Sold chart', () => {
  const sold = (createdAt: string, netCentavos: number) => makeOrder({ createdAt, netCentavos });

  it('[F12-06] a day by hour, from the first to the last hour with a sale', () => {
    const bars = salesSeries([sold(at(1), 100), sold(at(1), 50), sold(at(4), 200)], range, '2026-04-10');
    expect(bars.map((b) => [b.label, b.netCentavos])).toEqual([['9 AM', 150], ['10 AM', 0], ['11 AM', 0], ['12 PM', 200]]);
  });

  it('[F12-06] a week by weekday up to today, a month by date', () => {
    const week = salesSeries([sold(at(1), 100)], { fromKey: '2026-04-06', toKey: '2026-04-12' }, '2026-04-10');
    expect(week.map((b) => [b.label, b.netCentavos])).toEqual([['Mon', 0], ['Tue', 0], ['Wed', 0], ['Thu', 0], ['Fri', 100]]);
    const month = salesSeries([sold(at(1), 100)], { fromKey: '2026-04-01', toKey: '2026-04-30' }, '2026-06-01');
    expect(month).toHaveLength(30);
    expect(month[9]).toMatchObject({ label: '10', fullLabel: 'Fri 2026-04-10', netCentavos: 100 });
  });

  it('[F12-06] longer periods by month; nothing when nothing sold', () => {
    const quarter = { fromKey: '2026-04-01', toKey: '2026-06-30' };
    expect(salesSeries([sold(at(1), 100)], quarter, '2026-12-01').map((b) => [b.fullLabel, b.netCentavos])).toEqual([['Apr 2026', 100], ['May 2026', 0], ['Jun 2026', 0]]);
    expect(salesSeries([sold(at(1), 100)], quarter, '2026-05-02')).toHaveLength(2);
    expect(salesSeries([makeOrder({ createdAt: at(1), voided: true })], range, '2026-04-10')).toEqual([]);
  });
});
