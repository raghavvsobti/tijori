import { describe, expect, it } from 'vitest';
import { memoryStorage } from '@tijori/capture';
import { readJson, writeJson } from './persisted';
import { STOCKS_KEY, type Stock } from './investments';
import { PRICE_STATUS_KEY, syncPrices, type PriceStatus } from './price-sync';
import type { Fetcher } from './prices';

const stock: Stock = { id: 'a', symbol: 'TCS', market: 'India', units: 12, investedMinor: 4_440_000, priceMinor: 341_250 };
const ok =
  (price: number): Fetcher =>
  async () => ({ ok: true, json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: price, currency: 'INR' } }] } }) });

describe('daily price sync', () => {
  it('fetches once a day, saves prices and status, and runs again when forced', async () => {
    const { settings } = memoryStorage();
    writeJson(settings, STOCKS_KEY, [stock]);
    let calls = 0;
    const counting: Fetcher = async (u, i) => (calls++, ok(3500)(u, i));
    const s1 = await syncPrices(settings, false, counting);
    expect(s1).toMatchObject({ updated: 1, total: 1 });
    expect(readJson<Stock[]>(settings, STOCKS_KEY, [])[0]!.priceMinor).toBe(350_000);
    await syncPrices(settings, false, counting);
    expect(calls).toBe(1);
    await syncPrices(settings, true, counting);
    expect(calls).toBe(2);
  });

  it('tries again the same day when the last attempt got nothing', async () => {
    const { settings } = memoryStorage();
    writeJson(settings, STOCKS_KEY, [stock]);
    await syncPrices(settings, false, async () => ({ ok: false, json: async () => ({}) }));
    expect(readJson<PriceStatus | null>(settings, PRICE_STATUS_KEY, null)?.updated).toBe(0);
    const s = await syncPrices(settings, false, ok(3600));
    expect(s?.updated).toBe(1);
  });

  it('does nothing without stocks', async () => {
    const { settings } = memoryStorage();
    expect(await syncPrices(settings, true, ok(1))).toBeNull();
  });
});
