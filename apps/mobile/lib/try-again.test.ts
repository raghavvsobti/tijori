import { describe, expect, it, vi } from 'vitest';
import { tryAgain } from './try-again';

const fast = { waitMs: 10, restMs: 1 };

describe('tryAgain', () => {
  it('gives the first answer without trying again', async () => {
    const load = vi.fn(async () => 'font');
    expect(await tryAgain(load, fast)).toBe('font');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('gets past a load that never answers, one that throws and one that gives null', async () => {
    let n = 0;
    const load = vi.fn((): Promise<string | null> => {
      n += 1;
      if (n === 1) return new Promise(() => undefined);
      if (n === 2) return Promise.reject(new Error('no file'));
      return Promise.resolve(n === 3 ? null : 'font');
    });
    expect(await tryAgain(load, fast)).toBe('font');
    expect(load).toHaveBeenCalledTimes(4);
  });
  it('gives null once every try failed', async () => {
    const load = vi.fn(() => new Promise<string | null>(() => undefined));
    expect(await tryAgain(load, { ...fast, tries: 2 })).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
