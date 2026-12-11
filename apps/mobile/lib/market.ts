import type { CurrencyCode } from '@tijori/core';
import type { MetalRates } from './metals';
import type { Market, Stock } from './investments';
import { fetchQuote, type Fetcher } from './prices';

/**
 * The market drawer: live AED to INR, gold and silver per 10 grams in Dubai and Chandigarh, and a watchlist of stocks.
 * Prices are live spot from the same feed as the rest of the app. A shop's board price differs by a little making
 * premium, so the drawer says "about".
 */
export const GRAMS_PER_OZ = 31.1034768;

/** India adds customs duty on imported gold and silver (6%: 5% basic + 1% cess since July 2024) and 3% GST at sale. Dubai adds neither on bullion. */
export const INDIA_DUTY = 0.06;
export const INDIA_GST = 0.03;

export type Place = 'dubai' | 'chandigarh';
export const PLACE_CURRENCY: Record<Place, CurrencyCode> = { dubai: 'AED', chandigarh: 'INR' };

/** One unit of `from` in `to`, from the USD rates. Null when either rate is missing. */
export function fxRate(rates: MetalRates | null, from: CurrencyCode, to: CurrencyCode): number | null {
  if (from === to) return 1;
  const a = from === 'USD' ? 1 : rates?.fx[from];
  const b = to === 'USD' ? 1 : rates?.fx[to];
  return a && b ? b / a : null;
}

/**
 * Price of 10 grams in a place, in that place's currency (major units). `share` is the purity: 1 for 24K or fine
 * silver, 0.916 for 22K. Chandigarh carries India's duty and GST. Null when a rate is missing.
 */
export function per10g(rates: MetalRates | null, metal: 'Gold' | 'Silver', place: Place, share = 1): number | null {
  const usdOz = rates?.usdPerOz[metal];
  const cur = PLACE_CURRENCY[place];
  const fx = rates?.fx[cur];
  if (!usdOz || !fx) return null;
  const spot = (usdOz / GRAMS_PER_OZ) * 10 * share * fx;
  return place === 'chandigarh' ? spot * (1 + INDIA_DUTY) * (1 + INDIA_GST) : spot;
}

/** A stock to follow, owned or not. */
export interface Watch {
  id: string;
  symbol: string;
  market: Market;
  /** Last price and yesterday's close, in minor units, and when it was fetched. */
  priceMinor?: number;
  prevCloseMinor?: number;
  at?: string;
}

export const WATCH_KEY = 'watchlist';

/** Day's change as a percentage, or null without both prices. */
export function dayChange(w: Pick<Watch, 'priceMinor' | 'prevCloseMinor'>): number | null {
  return w.priceMinor && w.prevCloseMinor ? ((w.priceMinor - w.prevCloseMinor) / w.prevCloseMinor) * 100 : null;
}

/** Adds a symbol unless it is already followed on that market. Symbols are kept in capitals. */
export function addWatch(list: readonly Watch[], symbol: string, market: Market, id: string): Watch[] {
  const sym = symbol.trim().toUpperCase();
  if (!sym || list.some((w) => w.symbol === sym && w.market === market)) return [...list];
  return [...list, { id, symbol: sym, market }];
}

/** Fetches every followed stock's price. A stock it cannot price keeps its last one. */
export async function refreshWatch(list: readonly Watch[], fetcher: Fetcher, at: string): Promise<Watch[]> {
  return Promise.all(
    list.map(async (w) => {
      const q = await fetchQuote({ symbol: w.symbol, market: w.market } as Stock, fetcher);
      return q ? { ...w, priceMinor: q.priceMinor, at, ...(q.prevCloseMinor ? { prevCloseMinor: q.prevCloseMinor } : {}) } : w;
    }),
  );
}
