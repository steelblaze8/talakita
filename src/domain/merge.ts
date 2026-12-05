/**
 * Merge import (HANDOFF §5.6): upsert by id, later `updatedAt` wins.
 * Ties keep the local record, so re-importing the same file changes nothing.
 * Orders and items also obey the append-only rule: a newer copy that changes
 * anything other than void/print fields is rejected, not applied.
 */
import type { BackupFile } from './backup.ts';
import { isAllowedItemChange, isAllowedOrderChange } from './order.ts';
import type { Business, DayClose, Order, OrderItem, PaymentGroup, Product } from './types.ts';

export interface Versioned {
  id: string;
  updatedAt: string;
}

export interface MergePlan<T> {
  /** Records the data layer should put (insert or replace). */
  toPut: T[];
  added: number;
  updated: number;
  skipped: number;
  /** Newer copies that break the append-only rule; ignored. */
  rejected: number;
}

export function mergeRecords<T extends Versioned>(
  local: readonly T[],
  incoming: readonly T[],
  canReplace: (existing: T, incoming: T) => boolean = () => true,
): MergePlan<T> {
  const byId = new Map(local.map((r) => [r.id, r]));
  const plan: MergePlan<T> = { toPut: [], added: 0, updated: 0, skipped: 0, rejected: 0 };
  // If a file lists the same id twice, the newest copy counts.
  const newestIncoming = new Map<string, T>();
  for (const r of incoming) {
    const seen = newestIncoming.get(r.id);
    if (!seen || Date.parse(r.updatedAt) > Date.parse(seen.updatedAt)) newestIncoming.set(r.id, r);
  }
  for (const r of newestIncoming.values()) {
    const existing = byId.get(r.id);
    if (!existing) {
      plan.toPut.push(r);
      plan.added += 1;
    } else if (Date.parse(r.updatedAt) <= Date.parse(existing.updatedAt)) {
      plan.skipped += 1;
    } else if (canReplace(existing, r)) {
      plan.toPut.push(r);
      plan.updated += 1;
    } else {
      plan.rejected += 1;
    }
  }
  return plan;
}

export interface LocalData {
  products: readonly Product[];
  orders: readonly Order[];
  orderItems: readonly OrderItem[];
  dayCloses: readonly DayClose[];
  businesses?: readonly Business[];
  paymentGroups?: readonly PaymentGroup[];
}

export interface ImportPlan {
  products: MergePlan<Product>;
  orders: MergePlan<Order>;
  orderItems: MergePlan<OrderItem>;
  /** Same newer-wins rule (HANDOFF_v2 §1); a re-close is a new record, not an edit. */
  dayCloses: MergePlan<DayClose>;
  /** Schema v5 (F6-04): newer wins. */
  businesses: MergePlan<Business>;
  paymentGroups: MergePlan<PaymentGroup>;
}

export function planImport(local: LocalData, backup: BackupFile): ImportPlan {
  // Items of an order that is unpaid here may be edited (F4-07); others never change.
  const open = new Set(local.orders.filter((o) => o.paymentStatus === 'unpaid' && !o.voided).map((o) => o.id));
  return {
    products: mergeRecords(local.products, backup.products),
    orders: mergeRecords(local.orders, backup.orders, isAllowedOrderChange),
    orderItems: mergeRecords(local.orderItems, backup.orderItems, (a, b) => isAllowedItemChange(a, b, open.has(a.orderId))),
    dayCloses: mergeRecords(local.dayCloses, backup.dayCloses),
    businesses: mergeRecords(local.businesses ?? [], backup.businesses),
    paymentGroups: mergeRecords(local.paymentGroups ?? [], backup.paymentGroups),
  };
}

export function importChangesAnything(plan: ImportPlan): boolean {
  return (
    plan.products.toPut.length + plan.orders.toPut.length + plan.orderItems.toPut.length + plan.dayCloses.toPut.length +
      plan.businesses.toPut.length + plan.paymentGroups.toPut.length >
    0
  );
}

/** "3 new orders, 1 updated, 5 skipped" — orders are what the seller cares about. */
export function importSummaryText(plan: ImportPlan): string {
  const o = plan.orders;
  const p = plan.products;
  const orders = `${o.added} new ${o.added === 1 ? 'order' : 'orders'}, ${o.updated} updated, ${o.skipped} skipped`;
  const products = p.added + p.updated > 0 ? `; products: ${p.added} new, ${p.updated} updated` : '';
  const c = plan.dayCloses;
  const closes = c.added + c.updated > 0 ? `; day closes: ${c.added} new, ${c.updated} updated` : '';
  const rejected = o.rejected + plan.orderItems.rejected;
  const rejectedText = rejected > 0 ? `; ${rejected} not applied (saved orders can't be edited)` : '';
  return orders + products + closes + rejectedText;
}
