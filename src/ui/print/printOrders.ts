/**
 * Prints saved orders' slips (specs/v4 F8-05..12, F8-20). Loads each order
 * fresh, so a slip printed after Mark paid shows the payment. Voided orders
 * are skipped. Callers never await this before saving or paying (F8-09).
 */
import { getDb, getOrderWithItems, getSettings, listBusinesses } from '../../data/index.ts';
import { SlipPrinter, type SlipSource } from '../../print/printJobs.ts';
import { localPrintBook, type PrintBookStore } from '../../print/printQueue.ts';
import { logoFromJson } from '../../print/logo.ts';
import { printerService } from './usePrinter.ts';

async function loadSources(orderIds: readonly string[]): Promise<SlipSource[]> {
  const db = getDb();
  const [businesses, settings] = await Promise.all([listBusinesses(db), getSettings(db)]);
  const sources: SlipSource[] = [];
  for (const id of orderIds) {
    const data = await getOrderWithItems(db, id);
    if (!data || data.order.voided) continue;
    const business = businesses.find((b) => b.id === data.order.businessId);
    sources.push({ ...data, businessName: business?.fullName ?? settings?.businessName ?? '', logo: logoFromJson(business?.slipLogo) });
  }
  return sources;
}

let book: PrintBookStore | null = null;
let printer: SlipPrinter | null = null;

/** This phone's waiting slips and print records (F8-10, F8-11). */
export function printBook(): PrintBookStore {
  book ??= localPrintBook();
  return book;
}

export function slipPrinter(): SlipPrinter {
  printer ??= new SlipPrinter(printerService(), printBook(), loadSources);
  return printer;
}

/**
 * `tap`: started by a tap on Print, so it may open Chrome's chooser to
 * connect or reconnect first. Otherwise (Always) it prints only if the printer
 * is already connected, and queues the slip when not (F8-10). Resolves to the
 * number of slips sent.
 */
export function printOrders(orderIds: readonly string[], { tap }: { tap: boolean }): Promise<number> {
  return slipPrinter().printOrders(orderIds, { tap });
}
