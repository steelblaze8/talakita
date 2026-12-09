/** Printing order slips (specs/v4 F8-06, F8-08..12, F8-20), on top of PrinterService. */
import { renderSlipText } from '../domain/slip.ts';
import type { Order, OrderItem, PaymentGroup } from '../domain/types.ts';
import { encodeSlip } from './escpos.ts';
import type { MonoBitmap } from './logo.ts';
import { dequeue, enqueue, markPrinted, type PrintBookStore } from './printQueue.ts';
import type { PrinterService } from './printerService.ts';

/** Everything one slip needs. */
export interface SlipSource {
  order: Order;
  items: OrderItem[];
  group?: PaymentGroup | undefined;
  /** The business's full name (F8-13). */
  businessName: string;
  /** The business's slip logo on this phone; printed in place of the name (F8-20). */
  logo?: MonoBitmap | null | undefined;
}

/** The bytes of one slip. */
export function slipBytes(s: SlipSource): Uint8Array<ArrayBuffer> {
  const lines = renderSlipText(s.order, s.items, { fullName: s.businessName }, { group: s.group, logo: !!s.logo });
  return encodeSlip(lines, { logo: s.logo });
}

/**
 * After a tap on Print: connects first when needed. Chrome's chooser for a new
 * printer, Reconnect for the remembered one (F8-02). True when ready to print.
 */
export async function readyToPrint(service: PrinterService): Promise<boolean> {
  const { status } = service.getState();
  if (status === 'none') await service.connect();
  else if (status === 'disconnected' || status === 'error') await service.reconnect();
  const after = service.getState().status;
  return after === 'connected' || after === 'printing';
}

/** Prints the slips in order; stops at the first failure. Returns how many went out. */
export async function printSlips(
  service: PrinterService,
  sources: readonly SlipSource[],
  onSent: (orderId: string) => void = () => undefined,
): Promise<number> {
  let sent = 0;
  for (const s of sources) {
    if (!(await service.print(slipBytes(s)))) break;
    onSent(s.order.id);
    sent += 1;
  }
  return sent;
}

/** Loads slips for printing, in the order asked; voided or missing orders are left out. */
export type LoadSlips = (orderIds: readonly string[]) => Promise<SlipSource[]>;

/**
 * Prints slips and keeps the waiting queue (F8-09..12):
 * - a slip that can't go out is queued, unless the seller closed Chrome's chooser;
 * - the queue prints, oldest first, when the printer connects, or on Print waiting slips;
 * - every successful send is recorded (printedAt, printCount);
 * - voided orders leave the queue.
 * One job runs at a time, so slips never interleave. Nothing here is awaited by saving or paying.
 */
export class SlipPrinter {
  private readonly service: PrinterService;
  private readonly book: PrintBookStore;
  private readonly load: LoadSlips;
  private readonly now: () => string;
  private chain: Promise<unknown> = Promise.resolve();
  private flushing: Promise<number> | null = null;

  constructor(service: PrinterService, book: PrintBookStore, load: LoadSlips, now: () => string = () => new Date().toISOString()) {
    this.service = service;
    this.book = book;
    this.load = load;
    this.now = now;
  }

  private job<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private queue(orderIds: readonly string[]): void {
    if (orderIds.length) this.book.save(enqueue(this.book.load(), orderIds, this.now()));
  }

  private sent = (orderId: string): void => {
    this.book.save(markPrinted(this.book.load(), orderId, this.now()));
  };

  /**
   * `tap`: started by a tap on Print, so it may open Chrome's chooser first.
   * Otherwise (Always) it prints only when already connected, and queues when
   * not. Resolves to the number of slips sent.
   */
  async printOrders(orderIds: readonly string[], { tap }: { tap: boolean }): Promise<number> {
    const asked = this.now();
    const ready = tap ? await readyToPrint(this.service) : this.service.getState().status === 'connected';
    // Closing the chooser is the seller saying "not now": nothing is queued.
    const queueUnsent = !tap || this.service.getState().status === 'error';
    return this.job(async () => {
      // A slip the queue printed since the tap isn't printed twice.
      const book = this.book.load();
      const ids = orderIds.filter((id) => !((book.printed[id]?.printedAt ?? '') >= asked));
      const sources = await this.load(ids);
      if (!ready) {
        if (queueUnsent) this.queue(sources.map((s) => s.order.id));
        return 0;
      }
      const sent = await printSlips(this.service, sources, this.sent);
      if (sent < sources.length && (!tap || this.service.getState().status !== 'connected')) {
        this.queue(sources.slice(sent).map((s) => s.order.id));
      }
      return sent;
    });
  }

  /** Print waiting slips (F8-10), oldest first. With `tap`, connects first when needed. */
  async printWaiting({ tap }: { tap: boolean }): Promise<number> {
    if (tap && !(await readyToPrint(this.service))) return 0;
    if (this.service.getState().status !== 'connected') return 0;
    this.flushing ??= this.job(async () => {
      const ids = this.book.load().waiting.map((w) => w.orderId);
      const sources = await this.load(ids);
      const found = new Set(sources.map((s) => s.order.id));
      // Voided (F8-12) or gone: off the queue.
      this.book.save(dequeue(this.book.load(), ids.filter((id) => !found.has(id))));
      return printSlips(this.service, sources, this.sent);
    }).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** Removes slips from the queue: the seller's Remove, or a void (F8-10, F8-12). */
  remove(orderIds: readonly string[]): void {
    const book = this.book.load();
    const next = dequeue(book, orderIds);
    if (next !== book) this.book.save(next);
  }

  /** Prints the queue whenever the printer (re)connects (F8-10). Returns the unsubscribe. */
  watch(): () => void {
    let before = this.service.getState().status;
    return this.service.subscribe(() => {
      const now = this.service.getState().status;
      const reconnected = now === 'connected' && before !== 'connected' && before !== 'printing';
      before = now;
      if (reconnected && this.book.load().waiting.length > 0) void this.printWaiting({ tap: false });
    });
  }
}
