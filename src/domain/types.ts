/**
 * Domain record shapes (HANDOFF §4). The data layer stores exactly these.
 * Money is always integer centavos; timestamps are ISO-8601 UTC strings.
 */

export type DiscountType = 'none' | 'senior' | 'pwd';
export type BeneficiaryType = 'senior' | 'pwd';
export type PrintStatus = 'none' | 'queued' | 'printed';
export type TaxRegime = 'percentage3' | 'eight' | 'unset';
export type TaxBase = 'gross' | 'net';

export interface Product {
  id: string;
  name: string;
  priceCentavos: number;
  category: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Beneficiary {
  type: BeneficiaryType;
  name?: string;
  idNumber?: string;
}

export interface Order {
  id: string;
  deviceId: string;
  staffName: string;
  createdAt: string;
  updatedAt: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  businessName: string;
  staffName: string;
  deviceId: string;
  taxRegime: TaxRegime;
  taxBase: TaxBase;
  menuOwner: boolean;
  onboardingDone: boolean;
}

export interface Meta {
  key: string;
  value: string;
}
