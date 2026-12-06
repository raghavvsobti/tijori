import { MARKET_CURRENCY, type Market, type Stock } from './investments';

/** Yahoo Finance symbol for a holding: NSE gets ".NS", Dubai (DFM) ".AE", US as typed. A symbol
 *  that already has a suffix (HDFCBANK.BO for BSE, ALDAR.AD for Abu Dhabi) is used as it is. */
export function yahooSymbol(s: Pick<Stock, 'symbol' | 'market'>): string {
  const sym = s.symbol.trim().toUpperCase();
  if (sym.includes('.')) return sym;
  return s.market === 'India' ? `${sym}.NS` : s.market === 'UAE' ? `${sym}.AE` : sym;
}

export interface Quote {
  priceMinor: number;
  currency: string;
}

/** Reads Yahoo's chart response. Null when it has no price, an error, or another currency than the
 *  market's (a wrong exchange), so a bad answer never overwrites a good price. */
export function parseChart(json: unknown, market: Market): Quote | null {
  const meta = (json as { chart?: { result?: { meta?: { regularMarketPrice?: number; currency?: string } }[] } })?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  if (meta?.currency && meta.currency !== MARKET_CURRENCY[market]) return null;
  return { priceMinor: Math.round(price * 100), currency: MARKET_CURRENCY[market] };
}

export type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export async function fetchQuote(s: Stock, fetcher: Fetcher): Promise<Quote | null> {
  try {
    const res = await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(s))}?interval=1d&range=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return parseChart(await res.json(), s.market);
  } catch {
    return null;
  }
}

/** Fetches every holding's price. Returns the updated list and how many prices it got. Holdings it
 *  could not price keep their last price. */
export async function refreshPrices(stocks: readonly Stock[], fetcher: Fetcher, at: string): Promise<{ stocks: Stock[]; updated: number }> {
  const quotes = await Promise.all(stocks.map((s) => fetchQuote(s, fetcher)));
  let updated = 0;
  const next = stocks.map((s, i) => {
    const q = quotes[i];
    if (!q) return s;
    updated++;
    return { ...s, priceMinor: q.priceMinor, priceAt: at };
  });
  return { stocks: next, updated };
}
