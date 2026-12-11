import { describe, expect, it } from 'vitest';
import { addWatch, dayChange, fxRate, per10g, refreshWatch } from './market';
import type { MetalRates } from './metals';

const rates: MetalRates = { at: '2026-12-11T17:00', usdPerOz: { Gold: 3110.34768, Silver: 31.1034768 }, fx: { AED: 3.6725, INR: 88 } };

describe('market', () => {
  it('turns USD rates into AED to INR', () => {
    expect(fxRate(rates, 'AED', 'INR')).toBeCloseTo(23.962, 3);
    expect(fxRate(rates, 'INR', 'INR')).toBe(1);
    expect(fxRate(null, 'AED', 'INR')).toBeNull();
  });
  it('prices 10 grams in Dubai at spot and in Chandigarh with duty and GST', () => {
    // 3110.35 USD/oz is 100 USD a gram, so 1000 USD for 10 g
    expect(per10g(rates, 'Gold', 'dubai')).toBeCloseTo(3672.5, 1);
    expect(per10g(rates, 'Gold', 'dubai', 0.916)).toBeCloseTo(3672.5 * 0.916, 1);
    expect(per10g(rates, 'Gold', 'chandigarh')).toBeCloseTo(88000 * 1.06 * 1.03, 0);
    expect(per10g(rates, 'Silver', 'chandigarh')).toBeCloseTo(880 * 1.06 * 1.03, 1);
    expect(per10g({ ...rates, fx: {} }, 'Gold', 'dubai')).toBeNull();
  });
  it('follows a stock once, and works out the day', () => {
    const one = addWatch([], ' reliance ', 'India', 'w1');
    expect(one).toEqual([{ id: 'w1', symbol: 'RELIANCE', market: 'India' }]);
    expect(addWatch(one, 'RELIANCE', 'India', 'w2')).toHaveLength(1);
    expect(addWatch(one, 'RELIANCE', 'US', 'w2')).toHaveLength(2);
    expect(dayChange({ priceMinor: 11000, prevCloseMinor: 10000 })).toBe(10);
    expect(dayChange({ priceMinor: 11000 })).toBeNull();
  });
  it('keeps the last price of a stock it cannot fetch', async () => {
    const fetcher = async (url: string) =>
      url.includes('RELIANCE.NS') ? { ok: true, json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: 1500.5, currency: 'INR', previousClose: 1480 } }] } }) } : { ok: false, json: async () => ({}) };
    const out = await refreshWatch(
      [
        { id: 'a', symbol: 'RELIANCE', market: 'India' },
        { id: 'b', symbol: 'EMAAR', market: 'UAE', priceMinor: 900 },
      ],
      fetcher,
      'now',
    );
    expect(out[0]).toMatchObject({ priceMinor: 150050, prevCloseMinor: 148000, at: 'now' });
    expect(out[1]).toEqual({ id: 'b', symbol: 'EMAAR', market: 'UAE', priceMinor: 900 });
  });
});
