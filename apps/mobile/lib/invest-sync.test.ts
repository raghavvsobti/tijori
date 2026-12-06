import { describe, expect, it } from 'vitest';
import { kiteTokenLive } from './invest-sync';

describe('kiteTokenLive', () => {
  it('lasts until 6 AM the next day', () => {
    expect(kiteTokenLive('2026-12-06T09:00', '2026-12-06T23:00')).toBe(true);
    expect(kiteTokenLive('2026-12-06T09:00', '2026-12-07T05:59')).toBe(true);
    expect(kiteTokenLive('2026-12-06T09:00', '2026-12-07T06:00')).toBe(false);
    expect(kiteTokenLive('2026-12-06T05:00', '2026-12-06T07:00')).toBe(false);
    expect(kiteTokenLive('2026-11-30T07:00', '2026-12-01T03:00')).toBe(true);
    expect(kiteTokenLive(undefined, '2026-12-06T07:00')).toBe(false);
  });
});
