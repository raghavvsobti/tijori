import { useMemo } from 'react';
import { balanceOf, type CurrencyCode } from '@tijori/core';
import { useAppState } from './app-state';
import { balanceAsOf } from './clock';
import { isCard, outstandingOf } from './cards';
import { ASSETS_KEY, PROPERTIES_KEY, breakdown, currenciesHeld, type Breakdown, type Holdings, type OtherAsset, type Property } from './assets';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, type Deposit, type Sip, type Stock } from './investments';
import { PEOPLE_KEY, usePersisted, type Person } from './persisted';
import { todayIso } from './plans';

/** Everything the user holds, and net worth per currency built from it. */
export function useNetWorth(): { holdings: Holdings; currencies: CurrencyCode[]; byCurrency: Record<string, Breakdown> } {
  const { settings, accounts, store, netWorthByCurrency, version } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const [properties] = usePersisted<Property[]>(settings, PROPERTIES_KEY, []);
  const [assets] = usePersisted<OtherAsset[]>(settings, ASSETS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  return useMemo(() => {
    const holdings: Holdings = { deposits, sips, stocks, properties, assets, people };
    const today = todayIso();
    const currencies = currenciesHeld([...new Set(accounts.map((a) => a.currency))], holdings);
    const entries = store.entries();
    const owed = (c: CurrencyCode) => accounts.filter((a) => isCard(a) && a.currency === c).reduce((s, a) => s + outstandingOf(balanceOf(a.id, a.currency, entries, balanceAsOf()).minor), 0);
    const byCurrency = Object.fromEntries(currencies.map((c) => [c, breakdown(c, (netWorthByCurrency[c] ?? 0) + owed(c), holdings, today, owed(c))]));
    return { holdings, currencies, byCurrency };
    // version: ledger changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deposits, sips, stocks, properties, assets, people, accounts, netWorthByCurrency, version]);
}
