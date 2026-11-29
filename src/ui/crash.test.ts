import { describe, expect, it } from 'vitest';
import { classifyCrash } from './crash.ts';

const named = (name: string, message = 'x') => Object.assign(new Error(message), { name });

describe('classifyCrash', () => {
  it.each(['OpenFailedError', 'MissingAPIError', 'QuotaExceededError', 'UpgradeError', 'DatabaseClosedError'])(
    '%s is a storage problem',
    (name) => {
      expect(classifyCrash(named(name)).kind).toBe('storage');
    },
  );

  it('looks at the wrapped inner error too', () => {
    const wrapped = Object.assign(named('DexieError'), { inner: new DOMException('denied', 'SecurityError') });
    expect(classifyCrash(wrapped).kind).toBe('storage');
  });

  it('treats anything else as a screen error', () => {
    expect(classifyCrash(new TypeError('x is undefined'))).toEqual({
      kind: 'screen',
      detail: 'TypeError: x is undefined',
    });
  });

  it('copes with non-Error throws', () => {
    expect(classifyCrash('boom')).toEqual({ kind: 'screen', detail: 'Error: boom' });
    expect(classifyCrash(null)).toEqual({ kind: 'screen', detail: 'Error' });
  });
});
