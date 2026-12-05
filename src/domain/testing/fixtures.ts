// Test-only builders. Excluded from coverage; never imported by app code.
import type { DayClose, Order, OrderItem, PricedProduct } from '../types.ts';

let seq = 0;
export const nextId = (prefix = 'id'): string => `${prefix}-${++seq}`;

export function makeOrder(overrides: Partial<Order> = {}): Order {
  const createdAt = overrides.createdAt ?? '2026-04-10T02:00:00.000Z';
  return {
    id: nextId('order'),
    businessId: 'stall',
    paymentStatus: 'paid',
    paidAt: createdAt,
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
    selectedOptions: [],
    displayName: overrides.productName ?? 'Pancit',
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/**
 * HANDOFF_v2 worked-example product: Milktea base ₱89.00; Flavor (required,
 * no default), Size (required, 500ml default, 700ml +₱20), Add-ons
 * (choose several: Pearls +₱10, Nata +₱10, hidden Pudding +₱15).
 * Group sortOrder puts Flavor first even though it's listed second.
 */
export function makeMilktea(overrides: Partial<PricedProduct> = {}): PricedProduct {
  return makeProduct({
    id: 'p-milktea',
    name: 'Milktea',
    category: 'Milktea',
    priceCentavos: 8900,
    optionGroups: [
      {
        id: 'g-size',
        name: 'Size',
        required: true,
        multi: false,
        sortOrder: 1,
        options: [
          { id: 'o-500', name: '500ml', priceDeltaCentavos: 0, isDefault: true, active: true },
          { id: 'o-700', name: '700ml', priceDeltaCentavos: 2000, active: true },
        ],
      },
      {
        id: 'g-flavor',
        name: 'Flavor',
        required: true,
        multi: false,
        sortOrder: 0,
        options: [
          { id: 'o-okinawa', name: 'Okinawa', priceDeltaCentavos: 0, active: true },
          { id: 'o-winter', name: 'Wintermelon', priceDeltaCentavos: 0, active: true },
        ],
      },
      {
        id: 'g-add',
        name: 'Add-ons',
        required: false,
        multi: true,
        sortOrder: 2,
        options: [
          { id: 'o-pearls', name: 'Pearls', priceDeltaCentavos: 1000, active: true },
          { id: 'o-nata', name: 'Nata', priceDeltaCentavos: 1000, active: true },
          { id: 'o-pudding', name: 'Pudding', priceDeltaCentavos: 1500, active: false },
        ],
      },
    ],
    ...overrides,
  });
}

/** A schema v3 day close whose numbers add up (expected = start + sales; variance = counted − expected). */
export function makeDayClose(overrides: Partial<DayClose> = {}): DayClose {
  const startingCashCentavos = overrides.startingCashCentavos ?? 50_000;
  const expectedSalesCentavos = overrides.expectedSalesCentavos ?? 324_000;
  const countedCashCentavos = overrides.countedCashCentavos ?? 372_000;
  const expectedCashCentavos = startingCashCentavos + expectedSalesCentavos;
  const createdAt = overrides.createdAt ?? '2026-04-10T13:00:00.000Z';
  return {
    id: nextId('close'),
    businessId: 'stall',
    deviceId: 'device-a',
    staffName: "Ana's phone",
    businessDate: '2026-04-10',
    startingCashCentavos,
    expectedSalesCentavos,
    expectedCashCentavos,
    countedCashCentavos,
    varianceCentavos: countedCashCentavos - expectedCashCentavos,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/**
 * A product sold at the stall, as one business sells it (priceCentavos = its
 * price there), so it fits both the stored-product and the cart helpers.
 */
export function makeProduct(overrides: Partial<PricedProduct> = {}): PricedProduct {
  const priceCentavos = overrides.priceCentavos ?? 12_000;
  return {
    id: nextId('product'),
    name: 'Pancit',
    priceCentavos,
    perBusiness: { stall: { available: true, priceCentavos } },
    category: 'Meals',
    sortOrder: 0,
    active: true,
    optionGroups: [],
    needsPriceReview: false,
    createdAt: '2026-01-05T00:00:00.000Z',
    updatedAt: '2026-01-05T00:00:00.000Z',
    ...overrides,
  };
}

/** n orders of `centavos` each, spread across the given Manila-time ISO instants. */
export function ordersWorth(centavos: number, createdAt: string, extra: Partial<Order> = {}): Order {
  return makeOrder({ grossCentavos: centavos, netCentavos: centavos, createdAt, ...extra });
}
