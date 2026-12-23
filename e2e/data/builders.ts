/**
 * Test data builders with readable defaults (HANDOFF_v3 §1.3). Prices are
 * written in pesos for readability and stored as integer centavos, like the app.
 * Orders are built with the app's own domain code, so totals always add up.
 */
import {
  basePrice,
  cleanOptionGroups,
  createOrder,
  displayNameFor,
  voidOrder,
  type Beneficiary,
  type CartLine,
  type DayClose,
  type DiscountType,
  type Order,
  type OrderItem,
  type OptionGroup,
  type PaymentMethod,
  type Product,
  type ProductOption,
  type SelectedOption,
  type Settings,
} from '../../src/domain/index.ts';
import type { LegacyTemplate } from './templates.ts';

const CREATED = '2026-01-01T00:00:00.000Z';
export const DEVICE_A = 'device-a';
export const DEVICE_B = 'device-b';

const pesos = (p: number) => Math.round(p * 100);
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function aSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    businessName: "Aling Nena's Carinderia",
    staffName: "Ana's phone",
    deviceId: DEVICE_A,
    taxRegime: 'percentage3',
    taxBase: 'gross',
    menuOwner: true,
    onboardingDone: true,
    // The first-launch tips (specs/v4 F7-06) are dismissed unless a test wants them.
    tipsShown: ['switcher', 'unpaid'],
    ...overrides,
  };
}

export interface OptionSpec {
  name: string;
  /** Pesos added to the base price. */
  price?: number;
  isDefault?: boolean;
  active?: boolean;
}

export function anOption(spec: OptionSpec): ProductOption {
  return {
    id: `opt-${slug(spec.name)}`,
    name: spec.name,
    priceDeltaCentavos: pesos(spec.price ?? 0),
    ...(spec.isDefault ? { isDefault: true } : {}),
    active: spec.active ?? true,
  };
}

export interface OptionGroupSpec {
  name: string;
  required?: boolean;
  multi?: boolean;
  options: OptionSpec[];
}

export function anOptionGroup(spec: OptionGroupSpec, sortOrder = 0): OptionGroup {
  return {
    id: `grp-${slug(spec.name)}`,
    name: spec.name,
    required: spec.required ?? false,
    multi: spec.multi ?? false,
    sortOrder,
    options: spec.options.map(anOption),
  };
}

export interface ProductSpec {
  name: string;
  /** Pesos, e.g. 120 or 10.03. */
  price: number;
  category?: string;
  sortOrder?: number;
  active?: boolean;
  optionGroups?: OptionGroupSpec[];
  needsPriceReview?: boolean;
  templateKey?: string;
}

export function aProduct(spec: ProductSpec): Product {
  return {
    id: `prod-${slug(spec.name)}`,
    name: spec.name,
    perBusiness: { stall: { available: true, priceCentavos: pesos(spec.price) } },
    category: spec.category ?? 'Meals',
    sortOrder: spec.sortOrder ?? 0,
    active: spec.active ?? true,
    optionGroups: (spec.optionGroups ?? []).map(anOptionGroup),
    needsPriceReview: spec.needsPriceReview ?? false,
    ...(spec.templateKey ? { templateKey: spec.templateKey } : {}),
    createdAt: CREATED,
    updatedAt: CREATED,
  };
}

/** Builds a menu in tile order (sortOrder follows the list). */
export const aMenu = (specs: readonly ProductSpec[]): Product[] => specs.map((s, i) => aProduct({ ...s, sortOrder: i }));

/** The everyday test menu: two meals (one with an odd centavo price) and a drink. */
export const MENU: readonly ProductSpec[] = [
  { name: 'Pancit', price: 120, category: 'Meals' },
  { name: 'Lomi', price: 10.03, category: 'Meals' },
  { name: 'Iced tea', price: 35, category: 'Drinks' },
];

/** A menu as a seller types it into the product form (prices as text). */
export const asTyped = (specs: readonly ProductSpec[]) =>
  specs.map((s) => ({ name: s.name, price: String(s.price), ...(s.category ? { category: s.category } : {}) }));

/** Milktea ₱89: Flavor (required, no default), Size (500ml default, 700ml +₱20), Add-ons (several). */
export const MILKTEA: ProductSpec = {
  name: 'Milktea',
  price: 89,
  category: 'Meals',
  optionGroups: [
    { name: 'Flavor', required: true, options: [{ name: 'Okinawa' }, { name: 'Wintermelon' }] },
    { name: 'Size', required: true, options: [{ name: '500ml', isDefault: true }, { name: '700ml', price: 20 }] },
    { name: 'Add-ons', multi: true, options: [{ name: 'Pearls', price: 10 }, { name: 'Nata', price: 10 }] },
  ],
};

export interface LineSpec {
  product: Product;
  qty?: number;
  discount?: DiscountType;
  /** Option names to choose, in the product's group order. */
  options?: string[];
  /** "no egg" (specs/v4 F11-01). */
  note?: string;
}

export interface OrderSpec {
  lines: LineSpec[];
  /** When the order was saved (default: now); for a late entry, its sale time. */
  at?: Date;
  /** Late entry (specs/v4 F9-03): when it was really entered; `at` is then the sale time. */
  enteredAt?: Date;
  deviceId?: string;
  staffName?: string;
  /** Default: the first business that sells the first line's product. */
  business?: string;
  cashReceived?: number;
  beneficiaries?: Beneficiary[];
  voidReason?: string;
  /** "Ate Joy" (specs/v4 F3-02). */
  customer?: string;
  /** Saved unpaid (F3-06); needs `customer`. */
  payLater?: boolean;
  /** Default: cash (F10-03). */
  paymentMethod?: PaymentMethod;
  /** The order's own note (F11-03). */
  note?: string;
}

function cartLine({ product, qty = 1, discount = 'none', options = [], note }: LineSpec): CartLine {
  const chosen: SelectedOption[] = [];
  for (const g of product.optionGroups) {
    for (const o of g.options) {
      if (options.includes(o.name)) chosen.push({ groupName: g.name, optionName: o.name, priceDeltaCentavos: o.priceDeltaCentavos });
    }
  }
  const extra = chosen.reduce((n, s) => n + s.priceDeltaCentavos, 0);
  return {
    productId: product.id,
    productName: product.name,
    unitPriceCentavos: basePrice(product) + extra,
    qty,
    discountType: discount,
    selectedOptions: chosen,
    displayName: displayNameFor(product.name, chosen),
    ...(note ? { note } : {}),
  };
}

/** A saved order (and its items), made by the app's createOrder. */
export function anOrder(spec: OrderSpec): { order: Order; items: OrderItem[] } {
  const now = (spec.at ?? new Date()).toISOString();
  const saved = spec.enteredAt ? spec.enteredAt.toISOString() : now;
  const built = createOrder(
    {
      lines: spec.lines.map(cartLine),
      businessId: spec.business ?? Object.entries(spec.lines[0]?.product.perBusiness ?? {}).find(([, o]) => o.available)?.[0] ?? 'stall',
      deviceId: spec.deviceId ?? DEVICE_A,
      staffName: spec.staffName ?? "Ana's phone",
      ...(spec.cashReceived !== undefined ? { cashReceivedCentavos: pesos(spec.cashReceived) } : {}),
      ...(spec.beneficiaries ? { beneficiaries: spec.beneficiaries } : {}),
      ...(spec.customer !== undefined ? { customerLabel: spec.customer } : {}),
      ...(spec.payLater ? { payLater: true } : {}),
      ...(spec.paymentMethod ? { paymentMethod: spec.paymentMethod } : {}),
      ...(spec.note ? { note: spec.note } : {}),
      ...(spec.enteredAt ? { saleTime: now } : {}),
    },
    { now: saved, newId: () => crypto.randomUUID() },
  );
  return spec.voidReason ? { ...built, order: voidOrder(built.order, spec.voidReason, now) } : built;
}

/** Flattens several anOrder() results into seedable rows. */
export function ordersSeed(built: readonly { order: Order; items: OrderItem[] }[]): { orders: Order[]; orderItems: OrderItem[] } {
  return { orders: built.map((b) => b.order), orderItems: built.flatMap((b) => b.items) };
}

/**
 * Products as the app saves them from a starter template ("Use this menu"):
 * everything ticked except `untick`; `prices` (pesos) are edits made in the
 * review, so those products don't need a price check.
 */
export function fromTemplate(t: LegacyTemplate, opts: { untick?: string[]; prices?: Record<string, number> } = {}): Product[] {
  const toCentavos = (p: string) => Math.round(Number(p) * 100);
  return t.products
    .filter((p) => !(opts.untick ?? []).includes(p.name))
    .map((p, i): Product => {
      const edited = opts.prices?.[p.name];
      const optionGroups = cleanOptionGroups(
        (p.optionGroups ?? []).map((g, gi) => ({
          id: `${slug(p.name)}-g${gi}`,
          name: g.name,
          required: g.required,
          multi: g.multi,
          sortOrder: gi,
          options: g.options.map((o, oi) => ({
            id: `${slug(p.name)}-g${gi}-o${oi}`,
            name: o.name,
            priceDeltaCentavos: toCentavos(o.priceDelta),
            active: true,
            ...(o.isDefault ? { isDefault: true } : {}),
          })),
        })),
      );
      return {
        id: `prod-${slug(p.name)}`,
        name: p.name,
        perBusiness: { stall: { available: true, priceCentavos: edited === undefined ? toCentavos(p.basePrice) : pesos(edited) } },
        category: p.category,
        sortOrder: i,
        active: true,
        optionGroups,
        // A placeholder price needs checking until the seller confirms or edits it.
        needsPriceReview: !t.pricesConfirmed && edited === undefined,
        templateKey: p.templateKey,
        createdAt: CREATED,
        updatedAt: CREATED,
      };
    });
}
export interface DayCloseSpec {
  businessDate: string;
  /** Default 'stall': where pre-v4 closes were migrated (specs/v4 F6-03). */
  business?: string;
  /** Pesos. */
  starting: number;
  expectedSales: number;
  counted: number;
  deviceId?: string;
  staffName?: string;
}

/** A saved day close, e.g. one migrated from before v4. */
export function aDayClose(spec: DayCloseSpec): DayClose {
  const at = `${spec.businessDate}T13:00:00.000Z`;
  const expectedCash = pesos(spec.starting) + pesos(spec.expectedSales);
  return {
    id: crypto.randomUUID(),
    businessId: spec.business ?? 'stall',
    deviceId: spec.deviceId ?? DEVICE_A,
    staffName: spec.staffName ?? "Ana's phone",
    businessDate: spec.businessDate,
    startingCashCentavos: pesos(spec.starting),
    expectedSalesCentavos: pesos(spec.expectedSales),
    expectedCashCentavos: expectedCash,
    countedCashCentavos: pesos(spec.counted),
    varianceCentavos: pesos(spec.counted) - expectedCash,
    createdAt: at,
    updatedAt: at,
  };
}
