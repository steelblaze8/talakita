import { describe, expect, it } from 'vitest';
import { filterOrders, isFiltering, type OrderFilter } from './orderSearch.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const orders = [
  makeOrder({ id: '0000-aaaaaa1b2c3d', businessId: 'grumpys', netCentavos: 10_900, customerLabel: 'Ate Joy', paymentStatus: 'unpaid' }),
  makeOrder({ id: '0000-aaaaaaffffff', businessId: 'stall', netCentavos: 13_000, voided: true, voidReason: 'Mistake' }),
  makeOrder({ id: '0000-aaaaaa109109', businessId: 'stall', netCentavos: 8000, paymentMethod: 'gcash', note: 'deliver at 3' }),
];
const items = new Map([
  [orders[0]!.id, [makeItem({ productName: 'Beef Tapa', note: 'no egg' })]],
  [orders[1]!.id, [makeItem({ productName: 'Piña Colada' }), makeItem({ productName: 'Lemon', removed: true })]],
  [orders[2]!.id, [makeItem({ productName: 'Lemon' })]],
]);
const find = (f: OrderFilter) => filterOrders(orders, items, f).map((o) => orders.indexOf(o));

describe('finding orders', () => {
  it.each([
    ['ate j', [0]], ['pina', [1]], ['LEMON', [2]], ['egg', [0]], ['deliver', [2]],
    ['#1b2c3d', [0]], ['1b2c', [0]], ['109', [0]], ['₱109.00', [0]], ['', [0, 1, 2]], ['zzz', []], ['#tapa', []],
  ])('[F13-01] %j', (query, expected) => {
    expect(find({ query })).toEqual(expected);
  });

  it('[F13-02] filters by business and status, together with the search', () => {
    expect(find({ businessId: 'stall' })).toEqual([1, 2]);
    expect(find({ status: 'unpaid' })).toEqual([0]);
    expect(find({ status: 'voided' })).toEqual([1]);
    expect(find({ status: 'cashless' })).toEqual([2]);
    expect(find({ businessId: 'stall', query: 'tapa' })).toEqual([]);
    expect(isFiltering({ query: ' ' })).toBe(false);
    expect(isFiltering({ status: 'voided' })).toBe(true);
  });
});
