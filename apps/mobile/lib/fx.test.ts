import { describe, expect, it } from 'vitest';
import { combine, liveRate, rateFor } from './fx';
import type { MetalRates } from './metals';

const live: MetalRates = { at: 'x', usdPerOz: { Gold: 1, Silver: 1 }, fx: { INR: 88, AED: 3.6725 } };

describe('fx', () => {
  it('derives a live cross rate from USD rates', () => {
    expect(liveRate(live, 'AED', 'INR')).toBeCloseTo(23.962, 3);
    expect(liveRate(live, 'USD', 'INR')).toBe(88);
    expect(liveRate(null, 'AED', 'INR')).toBeNull();
  });
  it('prefers the typed rate', () => {
    expect(rateFor({ base: 'INR', rates: { AED: 24 } }, live, 'AED')).toEqual({ rate: 24, typed: true });
    expect(rateFor({ base: 'INR', rates: {} }, null, 'INR')).toEqual({ rate: 1, typed: false });
  });
  it('adds currencies up in the base', () => {
    expect(combine({ INR: 100_000_00, AED: 10_000_00 }, { base: 'INR', rates: { AED: 24 } }, null)).toEqual({ minor: 340_000_00, missing: [] });
    expect(combine({ INR: 100, USD: 100 }, { base: 'INR', rates: {} }, null)).toEqual({ minor: 100, missing: ['USD'] });
  });
});
