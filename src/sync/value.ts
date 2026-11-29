import type { Subscribable } from './types.ts';

/** A small observable value: the building block for adapter state. */
export class Value<T> implements Subscribable<T> {
  private current: T;
  private readonly listeners = new Set<(v: T) => void>();

  constructor(initial: T) {
    this.current = initial;
  }

  get(): T {
    return this.current;
  }

  set(next: T): void {
    if (Object.is(next, this.current)) return;
    this.current = next;
    for (const l of [...this.listeners]) l(next);
  }

  subscribe(listener: (value: T) => void): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => this.listeners.delete(listener);
  }
}
