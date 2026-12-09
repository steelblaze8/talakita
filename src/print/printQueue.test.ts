import { describe, expect, it } from 'vitest';
import {
  MAX_PRINT_RECORDS,
  PRINT_BOOK_KEY,
  dequeue,
  emptyBook,
  enqueue,
  localPrintBook,
  markPrinted,
  parseBook,
  printStatusOf,
} from './printQueue.ts';

const T1 = '2026-12-09T01:00:00.000Z';
const T2 = '2026-12-09T02:00:00.000Z';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

describe('the print book: waiting slips and print records (specs/v4 F8-10, F8-11)', () => {
  it('[F8-10] queues slips in order, once each', () => {
    let book = enqueue(emptyBook(), ['a', 'b'], T1);
    book = enqueue(book, ['b', 'c', 'c'], T2);
    expect(book.waiting).toEqual([
      { orderId: 'a', queuedAt: T1 },
      { orderId: 'b', queuedAt: T1 },
      { orderId: 'c', queuedAt: T2 },
    ]);
    expect(printStatusOf(book, 'a')).toBe('queued');
    expect(enqueue(book, [], T2)).toBe(book);
  });

  it('[F8-10] a slip can be removed from the queue', () => {
    const book = enqueue(emptyBook(), ['a', 'b'], T1);
    expect(dequeue(book, ['a']).waiting.map((w) => w.orderId)).toEqual(['b']);
    expect(dequeue(book, ['zzz'])).toBe(book);
    expect(printStatusOf(dequeue(book, ['a']), 'a')).toBe('none');
  });

  it('[F8-11] a successful send takes the slip off the queue, sets printedAt and counts it', () => {
    let book = enqueue(emptyBook(), ['a', 'b'], T1);
    book = markPrinted(book, 'a', T1);
    expect(book.waiting.map((w) => w.orderId)).toEqual(['b']);
    expect(book.printed.a).toEqual({ printedAt: T1, printCount: 1 });
    book = markPrinted(book, 'a', T2);
    expect(book.printed.a).toEqual({ printedAt: T2, printCount: 2 });
    expect(printStatusOf(book, 'a')).toBe('printed');
  });

  it('[F8-11] keeps only the newest print records', () => {
    let book = emptyBook();
    for (let i = 0; i <= MAX_PRINT_RECORDS; i++) {
      book = markPrinted(book, `o${i}`, new Date(Date.UTC(2026, 11, 1, 0, 0, i)).toISOString());
    }
    expect(Object.keys(book.printed)).toHaveLength(MAX_PRINT_RECORDS);
    expect(book.printed.o0).toBeUndefined();
    expect(book.printed[`o${MAX_PRINT_RECORDS}`]).toBeDefined();
  });

  it('[F8-11] is kept in this phone\'s localStorage, and a damaged copy reads as empty', () => {
    const storage = memoryStorage();
    const store = localPrintBook(storage);
    let changes = 0;
    const stop = store.subscribe(() => changes++);
    store.save(enqueue(store.load(), ['a'], T1));
    expect(changes).toBe(1);
    stop();
    expect(parseBook(storage.data[PRINT_BOOK_KEY] ?? null).waiting).toEqual([{ orderId: 'a', queuedAt: T1 }]);
    expect(localPrintBook(storage).load().waiting).toHaveLength(1);

    expect(parseBook(null)).toEqual(emptyBook());
    expect(parseBook('{not json')).toEqual(emptyBook());
    expect(parseBook('[1]')).toEqual(emptyBook());
    expect(parseBook(JSON.stringify({ waiting: [{ orderId: 1 }, { orderId: 'x', queuedAt: T1 }], printed: { y: { printedAt: T1, printCount: 2 }, z: 'bad' } })))
      .toEqual({ waiting: [{ orderId: 'x', queuedAt: T1 }], printed: { y: { printedAt: T1, printCount: 2 } } });
  });

  it('[F8-09] a full or blocked storage never stops printing', () => {
    const store = localPrintBook({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } });
    expect(store.load()).toEqual(emptyBook());
    store.save(enqueue(store.load(), ['a'], T1));
    expect(store.load().waiting).toHaveLength(1);
  });
});
