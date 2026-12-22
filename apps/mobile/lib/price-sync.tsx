import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Settings } from '@tijori/capture';
import { useAppState } from './app-state';
import { nowLocal } from './clock';
import { STOCKS_KEY, type Stock } from './investments';
import { readJson, writeJson } from './persisted';
import { refreshPrices, type Fetcher } from './prices';
import { dailyInvestSync } from './invest-sync';
import { ASSETS_KEY, isMetal, type OtherAsset } from './assets';
import { METAL_RATES_KEY, fetchMetalRates, metalValueMinor, type MetalRates } from './metals';
import type { CurrencyCode } from '@tijori/core';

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
  // Fresh enough when fetched in the last 15 minutes.
  if (!force && last && last.updated > 0 && minutesBetween(last.at, now) < 15) return last;
  running = true;
  try {
    const r = await refreshPrices(stocks, fetcher, now);
    // Re-read: the user may have added a stock while prices were loading.
    const latest = readJson<Stock[]>(settings, STOCKS_KEY, []);
    const byId = new Map(r.stocks.map((s) => [s.id, s]));
    writeJson(
      settings,
      STOCKS_KEY,
      latest.map((s) => {
        const n = byId.get(s.id);
        return n?.priceAt === now ? { ...s, priceMinor: n.priceMinor, priceAt: now, ...(n.prevCloseMinor ? { prevCloseMinor: n.prevCloseMinor } : {}) } : s;
      }),
    );
    const status: PriceStatus = { at: now, updated: r.updated, total: stocks.length };
    writeJson(settings, PRICE_STATUS_KEY, status);
    return status;
  } finally {
    running = false;
  }
}

/** Minutes from one local timestamp (YYYY-MM-DDTHH:mm) to another. */
export function minutesBetween(a: string, b: string): number {
  return (new Date(`${b}:00`).getTime() - new Date(`${a}:00`).getTime()) / 60_000;
}

let metalsRunning = false;

/** Gives every gold and silver holding today's value from the rates. */
export function revalueMetals(list: readonly OtherAsset[], rates: MetalRates | null): OtherAsset[] {
  return list.map((a) => {
    if (!isMetal(a.kind) || !a.grams) return a;
    const v = metalValueMinor(rates, a.kind, a.grams, a.purity, a.currency);
    return v === null ? a : { ...a, valueMinor: v };
  });
}

/** Fetches gold, silver and currency rates at most every 30 minutes (force skips that), then revalues metal holdings. */
export async function syncMetals(settings: Settings, currencies: readonly CurrencyCode[], force = false, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<MetalRates | null> {
  const last = readJson<MetalRates | null>(settings, METAL_RATES_KEY, null);
  const now = nowLocal();
  const wanted = [...new Set<CurrencyCode>([...currencies, 'INR', 'AED'])];
  const missing = wanted.some((c) => c !== 'USD' && !last?.fx[c]);
  if (metalsRunning) return last;
  if (!force && !missing && last && minutesBetween(last.at, now) < 30) return last;
  metalsRunning = true;
  try {
    const rates = await fetchMetalRates(wanted, last, fetcher, now);
    if (!rates) return last;
    writeJson(settings, METAL_RATES_KEY, rates);
    writeJson(settings, ASSETS_KEY, revalueMetals(readJson<OtherAsset[]>(settings, ASSETS_KEY, []), rates));
    return rates;
  } finally {
    metalsRunning = false;
  }
}

/** On launch and each time the app comes back. Each source keeps its own minimum gap. */
export function PriceSync() {
  const { settings, onboarded, accounts } = useAppState();
  const currencies = [...new Set(accounts.map((a) => a.currency))].sort().join(',');
  useEffect(() => {
    if (!onboarded) return undefined;
    const list = (currencies ? currencies.split(',') : []) as CurrencyCode[];
    const run = () => {
      void syncPrices(settings);
      void syncMetals(settings, list);
      void dailyInvestSync(settings)
        .then(() => syncPrices(settings, true))
        .then(() => import('./invest-report-sync').then((m) => void m.saveSnapshot(settings)))
        .catch(() => undefined);
    };
    run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') run();
    });
    return () => sub.remove();
  }, [settings, onboarded, currencies]);
  return null;
}
