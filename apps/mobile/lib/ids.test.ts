import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId, uuid } from './ids';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('ids', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('prefixes the id and never repeats across 1000 calls', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId('ent')));
    expect(ids.size).toBe(1000);
    expect([...ids][0]).toMatch(/^ent_/);
  });

  it('does not restart at 1 the way a launch-scoped counter does', () => {
    expect(newId('acc')).not.toBe('acc_1');
  });

  it('falls back to getRandomValues when randomUUID is missing', () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(7) });
    expect(uuid()).toMatch(V4);
  });

  it('falls back to Math.random when there is no crypto at all', () => {
    vi.stubGlobal('crypto', undefined);
    expect(uuid()).toMatch(V4);
  });
});
