/**
 * This phone's print book (specs/v4 F8-10..12, DECISIONS D77): the slips
 * waiting for the printer, and when each order was last printed. Kept in
 * localStorage next to the remembered printer: per phone, never synced, not
 * in backups. `Order.printStatus` (synced) is left at 'none'.
 */

/** A slip waiting for the printer (F8-10). */
export interface WaitingSlip {
  orderId: string;
  queuedAt: string;
}

/** F8-11: the last successful send and how many there were. */
export interface PrintRecord {
  printedAt: string;
  printCount: number;
}

export interface PrintBook {
  /** Oldest first: the order they print in. */
  waiting: WaitingSlip[];
  printed: Record<string, PrintRecord>;
}

export type LocalPrintStatus = 'none' | 'queued' | 'printed';

export const PRINT_BOOK_KEY = 'talakita.printBook';
/** Print records kept; the oldest go first. Keeps localStorage small (about 100 bytes each). */
export const MAX_PRINT_RECORDS = 500;

export const emptyBook = (): PrintBook => ({ waiting: [], printed: {} });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a stored book; anything unreadable becomes an empty book. */
export function parseBook(raw: string | null): PrintBook {
  if (!raw) return emptyBook();
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return emptyBook();
  }
  if (!isObject(v)) return emptyBook();
  const waiting = Array.isArray(v.waiting)
    ? v.waiting.filter((w): w is WaitingSlip => isObject(w) && typeof w.orderId === 'string' && typeof w.queuedAt === 'string')
    : [];
  const printed: Record<string, PrintRecord> = {};
  if (isObject(v.printed)) {
    for (const [id, r] of Object.entries(v.printed)) {
      if (isObject(r) && typeof r.printedAt === 'string' && typeof r.printCount === 'number') {
        printed[id] = { printedAt: r.printedAt, printCount: r.printCount };
      }
    }
  }
  return { waiting, printed };
}

/** Adds slips to the end of the queue; one already waiting keeps its place. */
export function enqueue(book: PrintBook, orderIds: readonly string[], at: string): PrintBook {
  const have = new Set(book.waiting.map((w) => w.orderId));
  const added = orderIds.filter((id) => !have.has(id) && (have.add(id), true)).map((orderId) => ({ orderId, queuedAt: at }));
  return added.length ? { ...book, waiting: [...book.waiting, ...added] } : book;
}

/** Takes slips off the queue (removed by the seller, voided, or gone). */
export function dequeue(book: PrintBook, orderIds: readonly string[]): PrintBook {
  const drop = new Set(orderIds);
  const waiting = book.waiting.filter((w) => !drop.has(w.orderId));
  return waiting.length === book.waiting.length ? book : { ...book, waiting };
}

/** A successful send (F8-11): off the queue, printedAt set, printCount + 1. */
export function markPrinted(book: PrintBook, orderId: string, at: string): PrintBook {
  const printCount = (book.printed[orderId]?.printCount ?? 0) + 1;
  let entries = Object.entries({ ...book.printed, [orderId]: { printedAt: at, printCount } });
  if (entries.length > MAX_PRINT_RECORDS) {
    entries = entries.sort(([, a], [, b]) => b.printedAt.localeCompare(a.printedAt)).slice(0, MAX_PRINT_RECORDS);
  }
  return { waiting: book.waiting.filter((w) => w.orderId !== orderId), printed: Object.fromEntries(entries) };
}

export function printStatusOf(book: PrintBook, orderId: string): LocalPrintStatus {
  if (book.waiting.some((w) => w.orderId === orderId)) return 'queued';
  return book.printed[orderId] ? 'printed' : 'none';
}

/** Where the book is kept, with change notifications for the UI. */
export interface PrintBookStore {
  load(): PrintBook;
  save(book: PrintBook): void;
  subscribe(listener: () => void): () => void;
}

/** The book in `storage` (localStorage in the app). A failed write keeps the last book in memory. */
export function localPrintBook(storage: Pick<Storage, 'getItem' | 'setItem'> = globalThis.localStorage): PrintBookStore {
  const listeners = new Set<() => void>();
  let cache: PrintBook | null = null;
  return {
    load() {
      if (!cache) {
        try {
          cache = parseBook(storage.getItem(PRINT_BOOK_KEY));
        } catch {
          cache = emptyBook();
        }
      }
      return cache;
    },
    save(book) {
      cache = book;
      try {
        storage.setItem(PRINT_BOOK_KEY, JSON.stringify(book));
      } catch {
        // Storage full or blocked: the queue still works until the app closes.
      }
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
