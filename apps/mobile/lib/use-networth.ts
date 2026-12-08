import { useMemo } from 'react';
import type { CurrencyCode } from '@tijori/core';
import { useAppState } from './app-state';
import { ASSETS_KEY, COUNT_OFF_KEY, PROPERTIES_KEY, breakdown, currenciesHeld, type Breakdown, type Holdings, type OtherAsset, type Property } from './assets';
import { LOANS_KEY, type Loan } from './loans';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, type Deposit, type Sip, type Stock } from './investments';
import { PEOPLE_KEY, usePersisted, type Person } from './persisted';
import { todayIso } from './plans';

/** Everything the user holds, and net worth per currency built from it. */
export function useNetWorth(): { holdings: Holdings; currencies: CurrencyCode[]; byCurrency: Record<string, Breakdown>; off: string[] } {
  const { settings, accounts, netWorthByCurrency, cardOwedByCurrency, version } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const [properties] = usePersisted<Property[]>(settings, PROPERTIES_KEY, []);
  const [assets] = usePersisted<OtherAsset[]>(settings, ASSETS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const [off] = usePersisted<string[]>(settings, COUNT_OFF_KEY, []);
  const memo = useMemo(() => {
    const holdings: Holdings = { deposits, sips, stocks, properties, assets, people, loans };
    const today = todayIso();
    const currencies = currenciesHeld([...new Set(accounts.map((a) => a.currency))], holdings);
    const byCurrency = Object.fromEntries(currencies.map((c) => [c, breakdown(c, netWorthByCurrency[c] ?? 0, holdings, today, cardOwedByCurrency[c] ?? 0)]));
    return { holdings, currencies, byCurrency };
    // version: ledger changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deposits, sips, stocks, properties, assets, people, loans, accounts, netWorthByCurrency, cardOwedByCurrency, version]);
  return { ...memo, off };
}
