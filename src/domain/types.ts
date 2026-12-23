/**
 * Domain record shapes (HANDOFF §4). The data layer stores exactly these.
 * Money is always integer centavos; timestamps are ISO-8601 UTC strings.
 */

export type DiscountType = 'none' | 'senior' | 'pwd';
export type BeneficiaryType = 'senior' | 'pwd';
export type PrintStatus = 'none' | 'queued' | 'printed';
/** How a sale was paid (specs/v4 F10). */
export type PaymentMethod = 'cash' | 'gcash' | 'maya';
export type TaxRegime = 'percentage3' | 'eight' | 'unset';
export type TaxBase = 'gross' | 'net';

/** Where a product is sold and at what base price (schema v5, F2-01). */
export interface BusinessOffer {
  available: boolean;
  /** Base price at this business; selected options add their deltas. */
  priceCentavos: number;
}

export interface Product {
  id: string;
  name: string;
  /** Per business (business id → offer). Shown on a business's menu only where available (schema v5, F2-01). */
  perBusiness: Record<string, BusinessOffer>;
  /** Optional emoji for the grid tile (schema v5, F2-06). */
  icon?: string;
  category: string;
  sortOrder: number;
  active: boolean;
  /** [] = simple product (schema v3, E1). */
  optionGroups: OptionGroup[];
  /** Set for products saved from a starter template until the seller confirms the price (schema v3, E5). */
  needsPriceReview: boolean;
  /** Stable template id, e.g. "milktea/milktea", for "Add from template" dedupe (schema v3, E5). */
  templateKey?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * A product as one business sells it: its base price there (from catalog
 * pricedMenu). The cart and option rules work on this (v4 T5: products store
 * only per-business prices).
 */
export type PricedProduct = Product & { priceCentavos: number };

export interface OptionGroup {
  id: string;
  name: string;
  required: boolean;
  /** false = choose one (exactly one if required, else zero or one); true = choose zero or more. */
  multi: boolean;
  sortOrder: number;
  options: ProductOption[];
}

/** HANDOFF_v2 calls this `Option`; renamed to avoid shadowing the DOM's `Option` constructor. */
export interface ProductOption {
  id: string;
  name: string;
  /** Integer centavos ≥ 0 added to the base price. */
  priceDeltaCentavos: number;
  isDefault?: boolean;
  /** Soft-hide: hidden options can't be chosen for new orders; never deleted. */
  active: boolean;
}

/** What was chosen, copied at the time of sale so later menu edits never change history. */
export interface SelectedOption {
  groupName: string;
  optionName: string;
  priceDeltaCentavos: number;
}

export interface Beneficiary {
  type: BeneficiaryType;
  name?: string;
  idNumber?: string;
}

export type PaymentStatus = 'unpaid' | 'paid';

export interface Order {
  id: string;
  /** Which business the sale belongs to (schema v5, F1-06). */
  businessId: string;
  /** "Ate Joy", "Table 2": who will pay later (schema v5, F3-03). */
  customerLabel?: string;
  /** Schema v5 (F3-05, F3-06). Orders before v5 are paid. */
  paymentStatus: PaymentStatus;
  /** When it was paid (schema v5); "Collected" counts by this date (F5). */
  paidAt?: string;
  /** GCash or Maya (F10-03); missing on a paid order means cash. Not indexed, no Dexie version (D80's exception). */
  paymentMethod?: PaymentMethod;
  /** "Deliver at 3" (F11). Optional, unindexed. */
  note?: string;
  /** Set when paid together with other orders (schema v5, F4-05). */
  paymentGroupId?: string;
  /** Change given for a single-order payment (schema v5, F3-04). */
  changeCentavos?: number;
  deviceId: string;
  staffName: string;
  /** When the sale happened (F9: a late entry's chosen sale time). Never changes. */
  createdAt: string;
  updatedAt: string;
  /**
   * When a late entry was really saved on the phone (specs/v4 F9-03, F9-14).
   * Set only on late entries; missing means entered at `createdAt`. Not
   * indexed, no Dexie version (D80's exception). Never changes.
   */
  enteredAt?: string;
  grossCentavos: number;
  discountCentavos: number;
  netCentavos: number;
  cashReceivedCentavos?: number;
  beneficiaries: Beneficiary[];
  voided: boolean;
  voidReason?: string;
  voidedAt?: string;
  printStatus: PrintStatus;
  schemaVersion: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId?: string;
  productName: string;
  unitPriceCentavos: number;
  qty: number;
  lineTotalCentavos: number;
  /** 0-based position in the order as rung up (schema v2). Keeps slip/CSV order stable. */
  lineNo: number;
  discountType: DiscountType;
  discountCentavos: number;
  /** Snapshot of chosen options; [] for simple products (schema v3). */
  selectedOptions: SelectedOption[];
  /** "Milktea – Okinawa, 700ml, Pearls"; equals productName when no options (schema v3). */
  displayName: string;
  /** "No egg" (F11). Optional, unindexed. */
  note?: string;
  /** Soft-removed while the order was unpaid (schema v5, F4-07). Never counts in totals. */
  removed?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** End-of-day cash count for one phone and one Manila business date (schema v3, E4). */
export interface DayClose {
  id: string;
  /** Each business has its own cash box (schema v5, F5-04). */
  businessId: string;
  deviceId: string;
  staffName: string;
  /** "YYYY-MM-DD" in Asia/Manila. */
  businessDate: string;
  startingCashCentavos: number;
  /** Snapshot at close time: this device's non-voided net sales for the date. */
  expectedSalesCentavos: number;
  /** startingCash + expectedSales. */
  expectedCashCentavos: number;
  countedCashCentavos: number;
  /** counted − expected; negative = short. */
  varianceCentavos: number;
  /** Optional count: bill value ("1000", "500", …) → number of bills; "coins" → centavos. */
  denominations?: Record<string, number>;
  note?: string;
  /** Set when this close replaces an earlier one for the same device and date. */
  supersedesId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * The settings the app works with: the store's part and this phone's part
 * together. Since schema v4 they are stored apart (StoreSettings syncs between
 * a store's phones, DeviceSettings never leaves the phone); the data layer joins them.
 */
export type Settings = Omit<StoreSettings, 'id' | 'updatedAt'> & DeviceSettings;

/** Shared by every phone of a store (schema v4, HANDOFF_E9 §4). */
export interface StoreSettings {
  id: string;
  businessName: string;
  taxRegime: TaxRegime;
  taxBase: TaxBase;
  updatedAt: string;
}

/** This phone only (schema v4, HANDOFF_E9 §4). */
export interface DeviceSettings {
  deviceId: string;
  staffName: string;
  menuOwner: boolean;
  onboardingDone: boolean;
  /** The business the app reopens on (schema v5, F1-04). */
  lastBusinessId?: string;
  /** One-time tips already dismissed (schema v5, F7-06). */
  tipsShown?: string[];
}

/** One of the owner's businesses (schema v5, F1-01). Synced. */
/**
 * A business's slip logo (specs/v4 F8-20, D80): a 1-bit bitmap ready for the
 * printer. Rows top to bottom, 8 pixels per byte, high bit first; `data` is base64.
 */
export interface SlipLogo {
  /** Pixels; a multiple of 8, at most 384 (the paper). */
  width: number;
  /** Pixels; at most 384. */
  height: number;
  data: string;
}

export interface Business {
  id: string;
  label: string;
  fullName: string;
  /** "#B45309" */
  color: string;
  sortOrder: number;
  /** Category names in menu order (F2-05). */
  categories: string[];
  /** Printed in place of the name (F8-20). Synced, so every phone prints the same slip. */
  slipLogo?: SlipLogo;
  createdAt: string;
  updatedAt: string;
}

/** Several unpaid orders of one business paid at once (schema v5, F4-05). Synced. */
export interface PaymentGroup {
  id: string;
  businessId: string;
  orderIds: string[];
  totalCentavos: number;
  /** GCash or Maya (F10-03); missing means cash. */
  paymentMethod?: PaymentMethod;
  cashReceivedCentavos?: number;
  changeCentavos?: number;
  paidAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Meta {
  key: string;
  value: string;
}
