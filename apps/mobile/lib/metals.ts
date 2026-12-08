import type { CurrencyCode } from '@tijori/core';
import type { Fetcher } from './prices';

export type Metal = 'Gold' | 'Silver';

/** Purity choices and the share of pure metal in each. */
export const PURITY: Record<Metal, { key: string; label: string; share: number }[]> = {
  Gold: [
    { key: '24K', label: '24K', share: 0.999 },
    { key: '22K', label: '22K', share: 0.916 },
    { key: '18K', label: '18K', share: 0.75 },
  ],
  Silver: [
    { key: '999', label: '999', share: 0.999 },
    { key: '925', label: '925', share: 0.925 },
  ],
};

export const METAL_RATES_KEY = 'metalRates';
const GRAMS_PER_OZ = 31.1034768;
const SYMBOL: Record<Metal, string> = { Gold: 'GC=F', Silver: 'SI=F' };

/** Spot prices in USD per troy ounce, and how many units of each currency one USD buys. */
export interface MetalRates {
  at: string;
  usdPerOz: Record<Metal, number>;
  fx: Partial<Record<CurrencyCode, number>>;
}

export const shareOf = (metal: Metal, purity: string | undefined): number => (PURITY[metal].find((p) => p.key === purity) ?? PURITY[metal][0]!).share;

/** Price of one gram of pure metal in a currency, in minor units. Null when that rate is missing. */
export function perGramMinor(rates: MetalRates | null, metal: Metal, currency: CurrencyCode): number | null {
  const fx = currency === 'USD' ? 1 : rates?.fx[currency];
  const oz = rates?.usdPerOz[metal];
  if (!oz || !fx) return null;
  return Math.round((oz / GRAMS_PER_OZ) * fx * 100);
}

/** What some grams at a purity are worth, in minor units. */
export function metalValueMinor(rates: MetalRates | null, metal: Metal, grams: number, purity: string | undefined, currency: CurrencyCode): number | null {
  const g = perGramMinor(rates, metal, currency);
  return g === null ? null : Math.round(g * grams * shareOf(metal, purity));
}

async function quote(symbol: string, fetcher: Fetcher): Promise<number | null> {
  try {
    const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const price = ((await res.json()) as { chart?: { result?: { meta?: { regularMarketPrice?: number } }[] } })?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

/** Fetches gold and silver spot and the USD rate of each currency. Keeps the old value of any
 *  number it could not get; null when it got nothing at all. */
export async function fetchMetalRates(currencies: readonly CurrencyCode[], prev: MetalRates | null, fetcher: Fetcher, at: string): Promise<MetalRates | null> {
  const fxList = [...new Set(currencies)].filter((c) => c !== 'USD');
  const [gold, silver, ...fx] = await Promise.all([quote(SYMBOL.Gold, fetcher), quote(SYMBOL.Silver, fetcher), ...fxList.map((c) => quote(`USD${c}=X`, fetcher))]);
  if (gold === null && silver === null && fx.every((x) => x === null)) return null;
  const next: MetalRates = { at, usdPerOz: { Gold: gold ?? prev?.usdPerOz.Gold ?? 0, Silver: silver ?? prev?.usdPerOz.Silver ?? 0 }, fx: { ...prev?.fx } };
  fxList.forEach((c, i) => {
    if (fx[i] !== null) next.fx[c] = fx[i]!;
  });
  return next;
}
