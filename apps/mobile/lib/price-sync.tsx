import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Settings } from '@tijori/capture';
import { useAppState } from './app-state';
import { nowLocal } from './clock';
import { STOCKS_KEY, type Stock } from './investments';
import { readJson, writeJson } from './persisted';
import { refreshPrices, type Fetcher } from './prices';

export const PRICE_STATUS_KEY = 'priceStatus';

export interface PriceStatus {
  /** Local YYYY-MM-DDTHH:mm of the last attempt. */
  at: string;
  updated: number;
  total: number;
}

let running = false;

/** Fetches every stock's price unless it already ran today (force skips that check). */
export async function syncPrices(settings: Settings, force = false, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<PriceStatus | null> {
  const stocks = readJson<Stock[]>(settings, STOCKS_KEY, []);
  const last = readJson<PriceStatus | null>(settings, PRICE_STATUS_KEY, null);
  const now = nowLocal();
  if (running || stocks.length === 0) return last;
  if (!force && last && last.at.slice(0, 10) === now.slice(0, 10) && last.updated > 0) return last;
  running = true;
  try {
    const r = await refreshPrices(stocks, fetcher, now);
    // Re-read: the user may have added a stock while prices were loading.
    const latest = readJson<Stock[]>(settings, STOCKS_KEY, []);
    const byId = new Map(r.stocks.map((s) => [s.id, s]));
    writeJson(settings, STOCKS_KEY, latest.map((s) => (byId.get(s.id)?.priceAt === now ? { ...s, priceMinor: byId.get(s.id)!.priceMinor, priceAt: now } : s)));
    const status: PriceStatus = { at: now, updated: r.updated, total: stocks.length };
    writeJson(settings, PRICE_STATUS_KEY, status);
    return status;
  } finally {
    running = false;
  }
}

/** Once a day: on launch, and when the app comes back on a new day. */
export function PriceSync() {
  const { settings, onboarded } = useAppState();
  useEffect(() => {
    if (!onboarded) return undefined;
    void syncPrices(settings);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncPrices(settings);
    });
    return () => sub.remove();
  }, [settings, onboarded]);
  return null;
}
