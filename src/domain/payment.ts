/**
 * Pay later (specs/v4 F4): marking orders paid, paying a customer's orders
 * together (one payment per business), editing unpaid orders, and the
 * Unpaid list. Pure: ids and time are injected.
 */
import { cartLines, type Cart, type CartEntry } from './cart.ts';
import { centavosToDisplay, sumCentavos } from './money.ts';
import { cleanNote, noteField } from './note.ts';
import { PAYMENT_METHOD_LABEL, methodField } from './paymentMethod.ts';
import { assertCashAllowed, cleanCustomerLabel, computeChange, computeOrder, OrderError, type CartLine, type PricingSettings } from './order.ts';
import { addDays, manilaDateKey, manilaDateTime } from './time.ts';
import type { Order, OrderItem, PaymentGroup, PaymentMethod } from './types.ts';

const PAID_LOCKED = 'Paid orders can’t be changed. Void it instead if it was a mistake.';
const VOIDED_LOCKED = 'Voided orders can’t be changed.';

/** Unpaid and not voided: the only orders whose items, customer or payment may change (F4-08). */
export function canEdit(order: Order): boolean {
  return order.paymentStatus === 'unpaid' && !order.voided;
}

function assertEditable(order: Order): void {
  if (order.voided) throw new OrderError(VOIDED_LOCKED);
  if (order.paymentStatus === 'paid') throw new OrderError(PAID_LOCKED);
}

function assertPayable(order: Order): void {
  if (order.voided) throw new OrderError('This order is voided.');
  if (order.paymentStatus === 'paid') throw new OrderError('This order is already paid.');
}

function cashShort(cash: number, due: number, who = ''): number {
  const change = computeChange(cash, due);
  if (!change.ok) throw new OrderError(`Cash${who ? ` for ${who}` : ''} is ${centavosToDisplay(change.shortByCentavos)} short.`);
  return change.changeCentavos;
}

/** Mark paid (F4-04): paidAt is now (today), even for an older order; cash and change if entered. */
export function markPaid(order: Order, opts: { cashCentavos?: number; method?: PaymentMethod; now: string }): Order {
  assertPayable(order);
  assertCashAllowed(opts.method, opts.cashCentavos);
  const paid: Order = { ...order, ...methodField(opts.method), paymentStatus: 'paid', paidAt: opts.now, updatedAt: opts.now };
  if (opts.cashCentavos === undefined) return paid;
  const changeCentavos = cashShort(opts.cashCentavos, order.netCentavos);
  return { ...paid, cashReceivedCentavos: opts.cashCentavos, changeCentavos };
}

export interface PayGroupOptions {
  /** One amount for everything, or cash per business id. Omit when no cash was entered. */
  cash?: number | Readonly<Record<string, number>>;
  /** Cash unless given (F10); GCash and Maya take no cash. */
  method?: PaymentMethod;
  now: string;
  newId: () => string;
  /** Business names for messages ("Cash for Grumpy's is ₱8.00 short."); defaults to the id. */
  labels?: Readonly<Record<string, string>>;
}

/**
 * Pay all (F4-05, F4-12): one PaymentGroup per business, in the order the
 * businesses first appear; cash and change live on the group, not the orders.
 * One cash amount over several businesses: each business gets exactly its
 * total and the last one gets the rest, so the change sits with it (D61).
 */
export function payGroup(orders: readonly Order[], opts: PayGroupOptions): { groups: PaymentGroup[]; orders: Order[] } {
  if (orders.length === 0) throw new OrderError('No orders to pay.');
  orders.forEach(assertPayable);
  assertCashAllowed(opts.method, opts.cash);
  const byBusiness = new Map<string, Order[]>();
  for (const o of orders) byBusiness.set(o.businessId, [...(byBusiness.get(o.businessId) ?? []), o]);
  const totals = [...byBusiness].map(([businessId, list]) => ({ businessId, list, total: sumCentavos(list.map((o) => o.netCentavos)) }));

  const cashFor = new Map<string, number>();
  if (typeof opts.cash === 'number') {
    cashShort(opts.cash, sumCentavos(totals.map((t) => t.total)));
    let left = opts.cash;
    totals.forEach((t, i) => {
      const share = i === totals.length - 1 ? left : t.total;
      cashFor.set(t.businessId, share);
      left -= share;
    });
  } else if (opts.cash) {
    for (const [id, amount] of Object.entries(opts.cash)) cashFor.set(id, amount);
  }

  const groups: PaymentGroup[] = [];
  const paidOrders = new Map<string, Order>();
  for (const t of totals) {
    const id = opts.newId();
    const cash = cashFor.get(t.businessId);
    const cashFields =
      cash === undefined
        ? {}
        : { cashReceivedCentavos: cash, changeCentavos: cashShort(cash, t.total, opts.labels?.[t.businessId] ?? t.businessId) };
    groups.push({
      id,
      businessId: t.businessId,
      orderIds: t.list.map((o) => o.id),
      totalCentavos: t.total,
      ...methodField(opts.method),
      ...cashFields,
      paidAt: opts.now,
      createdAt: opts.now,
      updatedAt: opts.now,
    });
    for (const o of t.list) {
      paidOrders.set(o.id, { ...o, ...methodField(opts.method), paymentStatus: 'paid', paidAt: opts.now, paymentGroupId: id, updatedAt: opts.now });
    }
  }
  return { groups, orders: orders.map((o) => paidOrders.get(o.id)!) };
}

/** A line of an edited order: `itemId` keeps a saved line (its saved price); none adds a line. */
export interface EditLine extends CartLine {
  itemId?: string;
}

export interface EditContext {
  now: string;
  newId: () => string;
  pricing?: PricingSettings;
  /** The order's note (F11-05); omit to leave it, '' to remove it. */
  note?: string;
}

export interface EditResult {
  order: Order;
  /** Every item of the order, removed ones included, by lineNo. */
  items: OrderItem[];
  /** Only the items to write (added, changed or newly removed). */
  changed: OrderItem[];
}

/**
 * Edit an unpaid order (F4-06, F4-07): change quantities and Senior/PWD
 * marks, add lines, remove lines. Removed items are kept with `removed: true`;
 * totals count only the rest. createdAt stays; updatedAt is now.
 */
export function applyEdit(order: Order, items: readonly OrderItem[], lines: readonly EditLine[], ctx: EditContext): EditResult {
  assertEditable(order);
  if (lines.length === 0) throw new OrderError('Nothing left on the order. Void the order instead.');
  const active = new Map(items.filter((i) => i.orderId === order.id && !i.removed).map((i) => [i.id, i]));
  const kept = new Set<string>();
  const plan = lines.map((line) => {
    const item = line.itemId !== undefined && !kept.has(line.itemId) ? active.get(line.itemId) : undefined;
    if (!item) return { item: undefined, cart: line };
    kept.add(item.id);
    const cart: CartLine = {
      ...(item.productId !== undefined ? { productId: item.productId } : {}),
      productName: item.productName,
      unitPriceCentavos: item.unitPriceCentavos,
      qty: line.qty,
      discountType: line.discountType,
      selectedOptions: item.selectedOptions,
      displayName: item.displayName,
      ...noteField(line.note),
    };
    return { item, cart };
  });
  const totals = computeOrder(
    plan.map((p) => p.cart),
    ctx.pricing,
  );

  let nextLineNo = Math.max(-1, ...items.filter((i) => i.orderId === order.id).map((i) => i.lineNo)) + 1;
  const changed: OrderItem[] = [];
  const result = new Map(items.filter((i) => i.orderId === order.id).map((i) => [i.id, i]));
  plan.forEach(({ item }, idx) => {
    const l = totals.lines[idx]!;
    if (item) {
      const note = cleanNote(l.note);
      if (item.qty === l.qty && item.discountType === l.discountType && item.note === note) return;
      const { note: _old, ...rest } = item;
      const next: OrderItem = {
        ...rest,
        ...noteField(note),
        qty: l.qty,
        discountType: l.discountType,
        lineTotalCentavos: l.lineTotalCentavos,
        discountCentavos: l.discountCentavos,
        updatedAt: ctx.now,
      };
      result.set(item.id, next);
      changed.push(next);
      return;
    }
    const added: OrderItem = {
      id: ctx.newId(),
      orderId: order.id,
      ...(l.productId !== undefined ? { productId: l.productId } : {}),
      productName: l.productName.trim(),
      unitPriceCentavos: l.unitPriceCentavos,
      qty: l.qty,
      lineTotalCentavos: l.lineTotalCentavos,
      lineNo: nextLineNo++,
      discountType: l.discountType,
      discountCentavos: l.discountCentavos,
      selectedOptions: (l.selectedOptions ?? []).map((s) => ({ ...s })),
      displayName: l.displayName?.trim() || l.productName.trim(),
      ...noteField(l.note),
      createdAt: ctx.now,
      updatedAt: ctx.now,
    };
    result.set(added.id, added);
    changed.push(added);
  });
  for (const item of active.values()) {
    if (kept.has(item.id)) continue;
    const removed: OrderItem = { ...item, removed: true, updatedAt: ctx.now };
    result.set(item.id, removed);
    changed.push(removed);
  }

  const all = [...result.values()].sort((a, b) => a.lineNo - b.lineNo);
  const orderNote = ctx.note === undefined ? order.note : cleanNote(ctx.note);
  if (changed.length === 0 && orderNote === order.note) return { order, items: all, changed };
  const { note: _oldNote, ...unnoted } = order;
  return {
    order: {
      ...unnoted,
      ...noteField(orderNote),
      grossCentavos: totals.grossCentavos,
      discountCentavos: totals.discountCentavos,
      netCentavos: totals.netCentavos,
      updatedAt: ctx.now,
    },
    items: all,
    changed: changed.sort((a, b) => a.lineNo - b.lineNo),
  };
}

/** Change customer (F4-10) on an unpaid order. */
export function changeCustomer(order: Order, label: string, now: string): Order {
  assertEditable(order);
  const customerLabel = cleanCustomerLabel(label);
  if (!customerLabel) throw new OrderError('Enter who will pay, like “Ate Joy” or “Table 2”.');
  if (customerLabel === order.customerLabel) return order;
  return { ...order, customerLabel, updatedAt: now };
}

/** Age of an unpaid order (F4-02), in Manila days: "5 min", "2 hrs", "yesterday", "3 days". */
export function unpaidAge(createdAt: string, now: Date): string {
  const today = manilaDateKey(now);
  const day = manilaDateKey(createdAt);
  if (day === today || day > today) {
    const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(createdAt)) / 60_000));
    if (minutes < 60) return `${Math.max(1, minutes)} min`;
    const hours = Math.floor(minutes / 60);
    return hours === 1 ? '1 hr' : `${hours} hrs`;
  }
  if (day === addDays(today, -1)) return 'yesterday';
  let days = 2;
  while (addDays(day, days) < today) days += 1;
  return `${days} days`;
}

export interface UnpaidGroup {
  /** The label as last typed (most recent order). */
  customer: string;
  /** Lower-cased, trimmed: what groups orders. */
  key: string;
  totalCentavos: number;
  /** Oldest first. */
  orders: Order[];
  /** Businesses in the group, in the order they first appear. */
  businessIds: string[];
  /** Age of the oldest order. */
  age: string;
}

/** The Unpaid list (F4-02, F4-03, F4-12): unpaid, not voided, grouped by customer, oldest group first. */
export function groupUnpaid(orders: readonly Order[], now: Date, businessId?: string): UnpaidGroup[] {
  const open = orders
    .filter((o) => canEdit(o) && (businessId === undefined || o.businessId === businessId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const groups = new Map<string, Order[]>();
  for (const o of open) {
    const key = cleanCustomerLabel(o.customerLabel ?? '').toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups].map(([key, list]) => ({
    customer: cleanCustomerLabel(list[list.length - 1]!.customerLabel ?? ''),
    key,
    totalCentavos: sumCentavos(list.map((o) => o.netCentavos)),
    orders: list,
    businessIds: [...new Set(list.map((o) => o.businessId))],
    age: unpaidAge(list[0]!.createdAt, now),
  }));
}

/** How far back customer suggestions look (F3-03). */
export const SUGGESTION_DAYS = 30;

/**
 * Customer suggestions (F3-03): labels used in the last 30 days on any
 * business, most recent first, one per name (its latest spelling), matching
 * the typed text anywhere, ignoring case.
 */
export function customerSuggestions(orders: readonly Order[], now: Date, query = '', limit = 6): string[] {
  const since = new Date(now.getTime() - SUGGESTION_DAYS * 86_400_000).toISOString();
  const q = cleanCustomerLabel(query).toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  const recent = orders.filter((o) => o.customerLabel && o.createdAt >= since).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const o of recent) {
    const label = cleanCustomerLabel(o.customerLabel!);
    const key = label.toLowerCase();
    if (!label || seen.has(key) || !key.includes(q)) continue;
    seen.add(key);
    out.push(label);
    if (out.length === limit) break;
  }
  return out;
}

/** The short note after saving (F3-07): "Saved · Unpaid · Ate Joy · ₱238.00", "Saved · Paid · Change ₱62.00". */
export function saveConfirmation(order: Order): string {
  if (order.paymentStatus === 'unpaid') {
    return `Saved · Unpaid · ${order.customerLabel ?? ''} · ${centavosToDisplay(order.netCentavos)}`;
  }
  if (order.paymentMethod !== undefined && order.paymentMethod !== 'cash') {
    return `Saved · Paid · ${PAYMENT_METHOD_LABEL[order.paymentMethod]} · ${centavosToDisplay(order.netCentavos)}`;
  }
  return order.changeCentavos !== undefined
    ? `Saved · Paid · Change ${centavosToDisplay(order.changeCentavos)}`
    : `Saved · Paid · ${centavosToDisplay(order.netCentavos)}`;
}

/**
 * Edit mode (F4-06): the order's lines (removed ones left out) as a cart,
 * each entry keyed by its item id so saving knows which lines were kept.
 */
export function cartFromItems(items: readonly OrderItem[]): Cart {
  const entries = items
    .filter((i) => !i.removed)
    .sort((a, b) => a.lineNo - b.lineNo)
    .map(
      (i): CartEntry => ({
        key: i.id,
        ...(i.productId !== undefined ? { productId: i.productId } : {}),
        productName: i.productName,
        unitPriceCentavos: i.unitPriceCentavos,
        qty: i.qty,
        discountType: i.discountType,
        ...(i.selectedOptions.length ? { selectedOptions: i.selectedOptions.map((s) => ({ ...s })) } : {}),
        ...(i.displayName && i.displayName !== i.productName ? { displayName: i.displayName } : {}),
        ...noteField(i.note),
      }),
    );
  return { entries, recent: entries.map((e) => e.key) };
}

/** The edited cart as edit lines: an entry still keyed by one of the order's items keeps that item. */
export function editLines(cart: Cart, items: readonly Pick<OrderItem, 'id'>[]): EditLine[] {
  const ids = new Set(items.map((i) => i.id));
  const lines = cartLines(cart);
  return cart.entries.map((e, i) => (ids.has(e.key) ? { ...lines[i]!, itemId: e.key } : lines[i]!));
}

/** "Copy summary" for Messenger (F4-11): the customer, what they owe, and each order. */
export function unpaidSummary(group: UnpaidGroup, items: readonly OrderItem[], businessLabels: Readonly<Record<string, string>>): string {
  const count = group.orders.length;
  const out = [`${group.customer} · ${centavosToDisplay(group.totalCentavos)} · ${count} ${count === 1 ? 'order' : 'orders'}`];
  for (const o of group.orders) {
    out.push(`${businessLabels[o.businessId] ?? o.businessId} · ${manilaDateTime(o.createdAt)} · ${centavosToDisplay(o.netCentavos)}`);
    const own = items.filter((i) => i.orderId === o.id && !i.removed).sort((a, b) => a.lineNo - b.lineNo);
    for (const i of own) out.push(`  ${i.qty} × ${i.displayName || i.productName}`);
  }
  return out.join('\n');
}
