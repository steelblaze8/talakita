/**
 * Order slip model (HANDOFF §6.4, §8). One structured model, several
 * renderers: the on-screen slip today, ESC/POS text and an image in Phase 2.
 * The footer is mandatory and is part of the model so no renderer can drop it.
 */
import { POWERED_BY } from '../config/brand.ts';
import { SLIP_FOOTER, SLIP_NAME } from '../copy.ts';
import { SENIOR_PWD_RATE } from './constants.ts';
import { centavosToDisplay } from './money.ts';
import { manilaDateTime } from './time.ts';
import type { Beneficiary, DiscountType, Order, OrderItem, PaymentGroup } from './types.ts';

/** Copy rule (§1): every slip carries the footer from src/copy.ts. */
export const SLIP_FOOTER_TEXT = SLIP_FOOTER;
export const SLIP_TITLE = SLIP_NAME;

export interface SlipLine {
  name: string;
  qty: number;
  unitPriceCentavos: number;
  lineTotalCentavos: number;
  /** Present on senior/PWD lines. */
  discount?: { label: string; amountCentavos: number };
}

export interface SlipModel {
  title: string;
  businessName: string;
  dateTime: string; // Manila 'YYYY-MM-DD HH:mm'
  staffName: string;
  orderRef: string; // short, human-readable
  lines: SlipLine[];
  grossCentavos: number;
  discountCentavos: number;
  netCentavos: number;
  cashCentavos?: number;
  changeCentavos?: number;
  beneficiaries: Beneficiary[];
  /** "Ate Joy" (specs/v4 F3-09), when the order has one. */
  customer?: string;
  /** PAID or UNPAID (F3-09). */
  status: 'PAID' | 'UNPAID';
  /** "Paid together with 2 other orders" (F4-05). */
  paidTogether?: string;
  voided: boolean;
  voidReason?: string;
  /** "Powered by <app> · <developer>" from src/config/brand.ts (HANDOFF_v3 §3.2), shown just above the footer. */
  poweredBy: string;
  footer: string;
}

const PCT = `${Math.round(SENIOR_PWD_RATE * 100)}%`;

export function discountLabel(type: Exclude<DiscountType, 'none'>): string {
  return `${type === 'senior' ? 'Senior' : 'PWD'} discount ${PCT}`;
}

/** Last 6 hex chars of the id, upper-case: enough to find an order in history. */
export function orderRef(id: string): string {
  return id.replace(/-/g, '').slice(-6).toUpperCase();
}

/** "Paid together with 2 other orders"; undefined when the group is this order alone. */
function paidTogetherText(group: PaymentGroup | undefined): string | undefined {
  const others = (group?.orderIds.length ?? 1) - 1;
  return others > 0 ? `Paid together with ${others} other ${others === 1 ? 'order' : 'orders'}` : undefined;
}

/** Cash and change: the group's when the order was paid together (F4-05), else the order's own. */
function cashOf(order: Order, group: PaymentGroup | undefined): { cashCentavos: number; changeCentavos: number } | undefined {
  if (group) {
    return group.cashReceivedCentavos !== undefined
      ? { cashCentavos: group.cashReceivedCentavos, changeCentavos: group.changeCentavos ?? group.cashReceivedCentavos - group.totalCentavos }
      : undefined;
  }
  return order.cashReceivedCentavos !== undefined
    ? { cashCentavos: order.cashReceivedCentavos, changeCentavos: order.changeCentavos ?? order.cashReceivedCentavos - order.netCentavos }
    : undefined;
}

export function buildSlip(order: Order, items: readonly OrderItem[], businessName: string, group?: PaymentGroup): SlipModel {
  const together = paidTogetherText(group);
  return {
    title: SLIP_TITLE,
    businessName,
    dateTime: manilaDateTime(order.createdAt),
    staffName: order.staffName,
    orderRef: orderRef(order.id),
    lines: items.map(
      (it): SlipLine => ({
        // HANDOFF_v2 §2.5: "Milktea – Okinawa, 700ml, Pearls"; just the product name for simple items.
        name: it.displayName || it.productName,
        qty: it.qty,
        unitPriceCentavos: it.unitPriceCentavos,
        lineTotalCentavos: it.lineTotalCentavos,
        ...(it.discountType !== 'none'
          ? { discount: { label: discountLabel(it.discountType), amountCentavos: it.discountCentavos } }
          : {}),
      }),
    ),
    grossCentavos: order.grossCentavos,
    discountCentavos: order.discountCentavos,
    netCentavos: order.netCentavos,
    ...cashOf(order, group),
    ...(together ? { paidTogether: together } : {}),
    beneficiaries: order.beneficiaries,
    ...(order.customerLabel ? { customer: order.customerLabel } : {}),
    status: order.paymentStatus === 'unpaid' ? 'UNPAID' : 'PAID',
    voided: order.voided,
    ...(order.voidReason !== undefined ? { voidReason: order.voidReason } : {}),
    poweredBy: POWERED_BY,
    footer: SLIP_FOOTER_TEXT,
  };
}

// ---------------------------------------------------------------------------
// Plain-text renderer (58 mm thermal printers fit 32 characters per line).

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const chunks = w.match(new RegExp(`.{1,${width}}`, 'g')) ?? [w];
    for (const c of chunks) {
      if (!line) line = c;
      else if (line.length + 1 + c.length <= width) line += ` ${c}`;
      else {
        lines.push(line);
        line = c;
      }
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function leftRight(left: string, right: string, width: number): string[] {
  const indent = /^\s*/.exec(left)?.[0] ?? '';
  const gap = width - right.length;
  const wrapped = wrap(left.trimStart(), Math.max(1, gap - 1 - indent.length)).map((l) => indent + l);
  const last = wrapped.pop() ?? '';
  return [...wrapped, last.padEnd(gap) + right];
}

const center = (s: string, width: number): string[] =>
  wrap(s, width).map((l) => ' '.repeat(Math.floor((width - l.length) / 2)) + l);

/** Monospace text slip. Peso sign kept: ESC/POS code pages are handled in Phase 2. */
export function slipToText(slip: SlipModel, width = 32): string {
  const rule = '-'.repeat(width);
  const out: string[] = [
    ...center(slip.businessName, width),
    ...center(slip.title.toUpperCase(), width),
    rule,
    ...leftRight(slip.dateTime, `#${slip.orderRef}`, width),
    ...wrap(slip.staffName, width),
    ...(slip.customer ? wrap(`Customer: ${slip.customer}`, width) : []),
    rule,
  ];
  if (slip.voided) out.push(...center(`*** VOIDED ***`, width), ...wrap(slip.voidReason ?? '', width), rule);
  for (const l of slip.lines) {
    out.push(...leftRight(`${l.qty} x ${l.name}`, centavosToDisplay(l.lineTotalCentavos), width));
    if (l.qty > 1) out.push(`  @ ${centavosToDisplay(l.unitPriceCentavos)}`);
    if (l.discount) out.push(...leftRight(`  ${l.discount.label}`, `-${centavosToDisplay(l.discount.amountCentavos)}`, width));
  }
  out.push(rule);
  if (slip.discountCentavos > 0) {
    out.push(...leftRight('Gross', centavosToDisplay(slip.grossCentavos), width));
    out.push(...leftRight('Discount', `-${centavosToDisplay(slip.discountCentavos)}`, width));
  }
  out.push(...leftRight('AMOUNT DUE', centavosToDisplay(slip.netCentavos), width));
  if (slip.cashCentavos !== undefined && slip.changeCentavos !== undefined) {
    out.push(...leftRight('Cash', centavosToDisplay(slip.cashCentavos), width));
    out.push(...leftRight('Change', centavosToDisplay(slip.changeCentavos), width));
  }
  out.push(...center(slip.status, width));
  if (slip.paidTogether) out.push(...center(slip.paidTogether, width));
  out.push(rule, ...wrap(slip.poweredBy, width), ...wrap(slip.footer, width));
  return out.join('\n');
}
