import type { CurrencyCode } from '@tijori/core';
import type { MetalRates } from './metals';

/** Conversion rates the user set in Settings, for one combined net worth. */
export const FX_KEY = 'fxRates';

export interface FxConfig {
  /** The currency the combined total is shown in. */
  base: CurrencyCode;
  /** 1 unit of the key currency = this many units of base. Empty means use the live rate. */
  rates: Partial<Record<CurrencyCode, number>>;
}

export const DEFAULT_FX: FxConfig = { base: 'INR', rates: {} };

/** Live rate from the daily USD rates Tijori already fetches for gold and silver. */
export function liveRate(live: MetalRates | null, from: CurrencyCode, to: CurrencyCode): number | null {
  if (from === to) return 1;
  const perUsd = (c: CurrencyCode) => (c === 'USD' ? 1 : live?.fx[c]);
  const a = perUsd(from);
  const b = perUsd(to);
  return a && b ? b / a : null;
}

/** The rate in use: the one typed in Settings, else the live one. */
export function rateFor(cfg: FxConfig, live: MetalRates | null, from: CurrencyCode): { rate: number; typed: boolean } | null {
  if (from === cfg.base) return { rate: 1, typed: false };
  const typed = cfg.rates[from];
  if (typed && typed > 0) return { rate: typed, typed: true };
  const r = liveRate(live, from, cfg.base);
  return r ? { rate: r, typed: false } : null;
}

/** All currencies added up in the base currency. Currencies without any rate are left out and listed. */
export function combine(totals: Partial<Record<CurrencyCode, number>>, cfg: FxConfig, live: MetalRates | null): { minor: number; missing: CurrencyCode[] } {
  let minor = 0;
  const missing: CurrencyCode[] = [];
  for (const [c, m] of Object.entries(totals) as [CurrencyCode, number][]) {
    const r = rateFor(cfg, live, c);
    if (!r) missing.push(c);
    else minor += Math.round(m * r.rate);
  }
  return { minor, missing };
}
