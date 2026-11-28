// Test-only builders. Excluded from coverage; never imported by app code.
import type { Order, OrderItem, Product } from '../types.ts';

let seq = 0;
export const nextId = (prefix = 'id'): string => `${prefix}-${++seq}`;

export function makeOrder(overrides: Partial<Order> = {}): Order {
  const createdAt = overrides.createdAt ?? '2026-04-10T02:00:00.000Z';
  return {
    id: nextId('order'),
    deviceId: 'device-a',
    staffName: "Ana's phone",
    createdAt,
    updatedAt: createdAt,
    grossCentavos: 10_000,
    discountCentavos: 0,
    netCentavos: 10_000,
    beneficiaries: [],
    voided: false,
    printStatus: 'none',
    schemaVersion: 1,
    ...overrides,
  };
}

export function makeItem(overrides: Partial<OrderItem> = {}): OrderItem {
  const createdAt = overrides.createdAt ?? '2026-04-10T02:00:00.000Z';
  return {
    id: nextId('item'),
    orderId: 'order-x',
    productName: 'Pancit',
    unitPriceCentavos: 12_000,
    qty: 1,
    lineTotalCentavos: 12_000,
    lineNo: 0,
    discountType: 'none',
    discountCentavos: 0,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: nextId('product'),
    name: 'Pancit',
    priceCentavos: 12_000,
    category: 'Meals',
    sortOrder: 0,
    active: true,
    createdAt: '2026-01-05T00:00:00.000Z',
    updatedAt: '2026-01-05T00:00:00.000Z',
    ...overrides,
  };
}

/** n orders of `centavos` each, spread across the given Manila-time ISO instants. */
export function ordersWorth(centavos: number, createdAt: string, extra: Partial<Order> = {}): Order {
  return makeOrder({ grossCentavos: centavos, netCentavos: centavos, createdAt, ...extra });
}
