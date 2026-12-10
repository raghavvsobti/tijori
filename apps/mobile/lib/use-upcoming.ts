import { useMemo } from 'react';
import { balanceOf } from '@tijori/core';
import { useAppState } from './app-state';
import { BILLS_KEY, type Bill } from './bills';
import { CARD_SETTINGS_KEY, isCard, outstandingOf, type CardSettings } from './cards';
import { balanceAsOf } from './clock';
import { INSURANCE_KEY, upcomingPremiums, type Policy } from './insurance';
import { DEPOSITS_KEY, SIPS_KEY, type Deposit, type Sip } from './investments';
import { LOANS_KEY, type Loan } from './loans';
import { PEOPLE_KEY, usePersisted, type Person } from './persisted';
import { todayIso } from './plans';
import { premiumRows, upcomingRows, type UpcomingRow } from './upcoming';

/** Bills, card dues, SIPs, deposits, EMIs and premiums due from today to `days` ahead, plus anything overdue. */
export function useUpcoming(days: number): UpcomingRow[] {
  const { settings, accounts, store, version } = useAppState();
  const [bills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const [cardSettings] = usePersisted<CardSettings>(settings, CARD_SETTINGS_KEY, {});
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [policies] = usePersisted<Policy[]>(settings, INSURANCE_KEY, []);
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const today = todayIso();
  return useMemo(() => {
    void version;
    const entries = store.entries();
    const cards = accounts.filter(isCard).map((account) => ({ account, outstandingMinor: outstandingOf(balanceOf(account.id, account.currency, entries, balanceAsOf()).minor) }));
    return upcomingRows({ bills, cards, cardSettings, deposits, sips, loans, people, extra: premiumRows(upcomingPremiums(policies, today, days)) }, today, days);
  }, [version, store, accounts, bills, cardSettings, deposits, sips, policies, loans, people, today, days]);
}
