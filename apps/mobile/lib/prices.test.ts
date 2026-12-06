import { describe, expect, it } from 'vitest';
import type { Stock } from './investments';
import { parseChart, refreshPrices, yahooSymbol, type Fetcher } from './prices';

const chart = (price: number | undefined, currency = 'INR') => ({ chart: { result: [{ meta: { regularMarketPrice: price, currency } }], error: null } });
const hdfc: Stock = { id: 'a', symbol: 'hdfcbank', market: 'India', units: 50, investedMinor: 8_250_000, priceMinor: 180_840 };
const aapl: Stock = { id: 'b', symbol: 'AAPL', market: 'US', units: 10, investedMinor: 198_000, priceMinor: 23_210 };
const emaar: Stock = { id: 'c', symbol: 'EMAAR', market: 'UAE', units: 100, investedMinor: 80_000, priceMinor: 800 };

describe('stock prices', () => {
  it('builds Yahoo symbols per market, and keeps a typed suffix', () => {
    expect(yahooSymbol(hdfc)).toBe('HDFCBANK.NS');
    expect(yahooSymbol({ symbol: 'hdfcbank.bo', market: 'India' })).toBe('HDFCBANK.BO');
    expect(yahooSymbol(aapl)).toBe('AAPL');
    expect(yahooSymbol(emaar)).toBe('EMAAR.AE');
  });

  it('reads a price and refuses junk or the wrong currency', () => {
    expect(parseChart(chart(1808.4), 'India')).toEqual({ priceMinor: 180_840, currency: 'INR' });
    expect(parseChart(chart(undefined), 'India')).toBeNull();
    expect(parseChart(chart(0), 'India')).toBeNull();
    expect(parseChart(chart(232.1, 'USD'), 'India')).toBeNull();
    expect(parseChart({ chart: { result: null, error: { code: 'Not Found' } } }, 'US')).toBeNull();
    expect(parseChart(null, 'US')).toBeNull();
  });

  it('updates what it can and keeps the last price for the rest', async () => {
    const fetcher: Fetcher = async (url) => {
      if (url.includes('HDFCBANK.NS')) return { ok: true, json: async () => chart(1850) };
      if (url.includes('AAPL')) return { ok: false, json: async () => ({}) };
      throw new Error('offline');
    };
    const r = await refreshPrices([hdfc, aapl, emaar], fetcher, '2026-12-06T19:55');
    expect(r.updated).toBe(1);
    expect(r.stocks[0]).toMatchObject({ priceMinor: 185_000, priceAt: '2026-12-06T19:55' });
    expect(r.stocks[1]).toEqual(aapl);
    expect(r.stocks[2]).toEqual(emaar);
  });
});
