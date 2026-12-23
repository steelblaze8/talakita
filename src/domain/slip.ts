/**
 * Order slip model (HANDOFF §6.4, §8). One structured model, several
 * renderers: the on-screen slip today, ESC/POS text and an image in Phase 2.
 * The footer is mandatory and is part of the model so no renderer can drop it.
 */
import { BRAND, POWERED_BY } from '../config/brand.ts';
import { SLIP_FOOTER, SLIP_NAME } from '../copy.ts';
import { SENIOR_PWD_RATE } from './constants.ts';
import { centavosToDisplay } from './money.ts';
import { manilaDateTime } from './time.ts';
import { PAYMENT_METHOD_LABEL, isCashless, paymentMethodOf } from './paymentMethod.ts';
import type { Beneficiary, Business, DiscountType, Order, OrderItem, PaymentGroup } from './types.ts';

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
  /** "No egg" (specs/v4 F11-04). */
  note?: string;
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
  /** "Paid by GCash" (F10-08); nothing for cash. */
  paidBy?: string;
  /** The order's note (F11-04). */
  note?: string;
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
  const method = paymentMethodOf(order);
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
        ...(it.note ? { note: it.note } : {}),
      }),
    ),
    grossCentavos: order.grossCentavos,
    discountCentavos: order.discountCentavos,
    netCentavos: order.netCentavos,
    ...cashOf(order, group),
    ...(method && isCashless(order) ? { paidBy: `Paid by ${PAYMENT_METHOD_LABEL[method]}` } : {}),
    ...(order.note ? { note: order.note } : {}),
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
    if (l.note) out.push(...wrap(`Note: ${l.note}`, width - 2).map((t) => `  ${t}`));
    if (l.discount) out.push(...leftRight(`  ${l.discount.label}`, `-${centavosToDisplay(l.discount.amountCentavos)}`, width));
  }
  if (slip.note) out.push(rule, ...wrap(`Note: ${slip.note}`, width));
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
  if (slip.paidBy) out.push(...center(slip.paidBy, width));
  if (slip.paidTogether) out.push(...center(slip.paidTogether, width));
  out.push(rule, ...wrap(slip.poweredBy, width), ...wrap(slip.footer, width));
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Printed slip for the PT-210 (specs/v4 F8-13..16, DECISIONS D73).

/** 58 mm paper, font A. Double height keeps the width, so tall lines fit too. */
export const SLIP_WIDTH = 32;

/**
 * One printed line and its style. The text is already laid out (wrapped,
 * right-aligned) and printable ASCII; `center` is left to the printer
 * (ESC a), so an inverted line is shaded only behind its text.
 */
export interface PrintLine {
  text: string;
  bold?: true;
  /** Double height (GS ! 0x01). */
  tall?: true;
  /** White on black (GS B). */
  invert?: true;
  center?: true;
}

export interface PrintSlipOptions {
  /** The order's payment group, when it was paid together with others (F4-05). */
  group?: PaymentGroup | undefined;
  /** The business has a slip logo: it prints in place of the name (F8-20). */
  logo?: boolean | undefined;
}

/** What the PT-210 can't print, in ASCII (F8-15). Accents are dropped by NFD first. */
const FALLBACK: Readonly<Record<string, string>> = {
  '₱': 'P',
  '·': '-',
  '–': '-',
  '—': '-',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '×': 'x',
};

/**
 * Printable ASCII only (F8-15, D73): ₱ → P, "Piña" → "Pina", other symbols
 * → "?". The PT-210 starts in Chinese double-byte mode, where any byte
 * ≥ 0x80 swallows the next one, so nothing else may reach it as text.
 */
export function toPrintable(text: string): string {
  return [...text.normalize('NFD')]
    .map((ch) => {
      const c = ch.codePointAt(0) ?? 0;
      if (c >= 0x20 && c < 0x7f) return ch;
      if (c >= 0x300 && c <= 0x36f) return ''; // combining accent left by NFD
      if (ch === '\t' || ch === '\n' || ch === '\r') return ' ';
      return FALLBACK[ch] ?? '?';
    })
    .join('');
}

function discountText(items: readonly OrderItem[]): string {
  const types = new Set(items.flatMap((i) => (i.discountType === 'none' ? [] : [i.discountType])));
  const [only] = [...types];
  return types.size === 1 && only ? discountLabel(only) : `Senior/PWD discount ${PCT}`;
}

/** "2 x " then the name wrapped under itself (hanging indent), the total on the last line. */
function itemLines(prefix: string, name: string, right: string, width: number): string[] {
  const pad = ' '.repeat(prefix.length);
  const lines = wrap(name, Math.max(1, width - prefix.length - right.length - 1)).map((l, i) => (i === 0 ? prefix : pad) + l);
  const last = lines.pop() ?? prefix;
  return [...lines, last.padEnd(width - right.length) + right];
}

/**
 * The customer order slip as 32-column lines (F8-13, F8-14). The customer
 * line shows only when the order has one. Beneficiary names and IDs are never
 * printed (F8-16); lines removed from an unpaid order
 * are left out. The encoder in src/print/escpos.ts turns this into bytes and
 * adds the 3-line feed.
 */
export function renderSlipText(
  order: Order,
  items: readonly OrderItem[],
  business: Pick<Business, 'fullName'>,
  opts: PrintSlipOptions = {},
): PrintLine[] {
  const W = SLIP_WIDTH;
  const kept = items.filter((i) => !i.removed).sort((a, b) => a.lineNo - b.lineNo);
  const slip = buildSlip(order, kept, business.fullName, opts.group);
  const money = (c: number) => toPrintable(centavosToDisplay(c));
  const plain = (texts: string[]) => texts.map((text): PrintLine => ({ text }));
  const rule: PrintLine = { text: '-'.repeat(W) };

  const out: PrintLine[] = [
    ...(opts.logo ? [] : wrap(toPrintable(slip.businessName), W).map((text): PrintLine => ({ text, bold: true, center: true }))),
    { text: slip.title.toUpperCase(), center: true },
  ];
  if (slip.voided) {
    out.push({ text: '*** VOIDED ***', bold: true, center: true });
    if (slip.voidReason) out.push(...plain(wrap(toPrintable(slip.voidReason), W)));
  }
  out.push(...plain(leftRight(slip.dateTime, `#${slip.orderRef}`, W)));
  if (slip.customer) out.push(...plain(wrap(toPrintable(`Customer: ${slip.customer}`), W)));
  out.push(rule);

  for (const it of kept) {
    const options = it.selectedOptions.map((o) => o.optionName).join(', ');
    const name = options ? it.productName : it.displayName || it.productName;
    out.push(...plain(itemLines(`${it.qty} x `, toPrintable(name), money(it.lineTotalCentavos), W)));
    if (options) out.push(...plain(wrap(toPrintable(options), W - 2).map((l) => `  ${l}`)));
    if (it.note) out.push(...plain(wrap(toPrintable(`Note: ${it.note}`), W - 2).map((l) => `  ${l}`)));
  }
  if (slip.note) out.push(rule, ...plain(wrap(toPrintable(`Note: ${slip.note}`), W)));

  out.push(rule, ...plain(leftRight('Subtotal', money(slip.grossCentavos), W)));
  if (slip.discountCentavos > 0) out.push(...plain(leftRight(discountText(kept), `-${money(slip.discountCentavos)}`, W)));
  out.push(...leftRight('TOTAL', money(slip.netCentavos), W).map((text): PrintLine => ({ text, bold: true, tall: true })));

  if (slip.status === 'UNPAID') {
    out.push({ text: ' UNPAID ', bold: true, tall: true, invert: true, center: true });
  } else {
    // No PAID line and no REPRINT line (owner, 2026-12-09): a paid slip just shows cash and change.
    if (slip.cashCentavos !== undefined && slip.changeCentavos !== undefined) {
      out.push(...plain(leftRight('Cash', money(slip.cashCentavos), W)), ...plain(leftRight('Change', money(slip.changeCentavos), W)));
    }
    if (slip.paidBy) out.push(...plain([slip.paidBy]));
    if (slip.paidTogether) out.push(...plain(wrap(slip.paidTogether, W)));
  }

  // Centred: the footer is two lines at 32 columns, and centred they read as one block (owner, 2026-12-09).
  out.push(rule, ...wrap(toPrintable(slip.footer), W).map((text): PrintLine => ({ text, center: true })));
  return out;
}

/** Settings → Printer → Test print (F8-01): proves text, bold, double height and the 32 columns. */
export function renderTestSlip(printerName: string, at: string): PrintLine[] {
  const W = SLIP_WIDTH;
  return [
    { text: toPrintable(`${BRAND.appName} test print`), bold: true, center: true },
    ...wrap(toPrintable(`Printer: ${printerName}`), W).map((text): PrintLine => ({ text })),
    { text: manilaDateTime(at) },
    { text: '-'.repeat(W) },
    { text: leftRight('1 x Sample item', toPrintable(centavosToDisplay(12_000)), W).join('') },
    { text: leftRight('TOTAL', toPrintable(centavosToDisplay(12_000)), W).join(''), bold: true, tall: true },
    { text: '-'.repeat(W) },
    ...wrap('If you can read this, printing works.', W).map((text): PrintLine => ({ text })),
  ];
}
