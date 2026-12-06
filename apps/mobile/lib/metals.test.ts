import { describe, expect, it } from 'vitest';
import { fetchMetalRates, metalValueMinor, perGramMinor, type MetalRates } from './metals';

const rates: MetalRates = { at: '2026-12-06T09:00', usdPerOz: { Gold: 3110.34768, Silver: 31.1034768 }, fx: { INR: 85, AED: 3.6725 } };
const reply = (price: number | null) => ({ ok: true, json: async () => ({ chart: { result: [{ meta: price === null ? {} : { regularMarketPrice: price } }] } }) });

describe('metals', () => {
  it('prices a gram of pure metal in each currency', () => {
    expect(perGramMinor(rates, 'Gold', 'USD')).toBe(10_000);
    expect(perGramMinor(rates, 'Gold', 'INR')).toBe(850_000);
    expect(perGramMinor(rates, 'Silver', 'AED')).toBe(367);
    expect(perGramMinor(rates, 'Gold', 'GBP' as never)).toBeNull();
    expect(perGramMinor(null, 'Gold', 'INR')).toBeNull();
  });
  it('values grams at a purity', () => {
    expect(metalValueMinor(rates, 'Gold', 10, '22K', 'INR')).toBe(Math.round(850_000 * 10 * 0.916));
    expect(metalValueMinor(rates, 'Gold', 10, undefined, 'USD')).toBe(Math.round(10_000 * 10 * 0.999));
    expect(metalValueMinor(rates, 'Silver', 100, '925', 'USD')).toBe(Math.round(100 * 100 * 0.925));
  });
  it('fetches spot and fx, keeping old numbers it could not get', async () => {
    const seen: string[] = [];
    const fetcher = async (url: string) => {
      seen.push(url);
      if (url.includes('GC%3DF')) return reply(3000);
      if (url.includes('USDINR')) return reply(86);
      return reply(null);
    };
    const r = await fetchMetalRates(['INR', 'AED', 'USD'], rates, fetcher, 'now');
    expect(r).toEqual({ at: 'now', usdPerOz: { Gold: 3000, Silver: 31.1034768 }, fx: { INR: 86, AED: 3.6725 } });
    expect(seen.some((u) => u.includes('USDUSD'))).toBe(false);
  });
  it('returns null when nothing came back', async () => {
    expect(await fetchMetalRates(['INR'], null, async () => ({ ok: false, json: async () => ({}) }), 'now')).toBeNull();
    expect(await fetchMetalRates(['INR'], null, async () => Promise.reject(new Error('offline')), 'now')).toBeNull();
  });
});
