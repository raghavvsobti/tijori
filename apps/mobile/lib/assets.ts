import { outstanding, type CurrencyCode, type IsoDate } from '@tijori/core';
import { MARKET_CURRENCY, depositHeld, depositProgress, sipValue, stockValue, type Deposit, type Sip, type Stock } from './investments';
import { outstandingMinor, type Loan } from './loans';
import type { Person } from './persisted';
import type { Tone } from './theme';

export const PROPERTIES_KEY = 'properties';
export const ASSETS_KEY = 'otherAssets';
export const HISTORY_KEY = 'netWorthHistory';

export type PropertyKind = 'Apartment' | 'Villa' | 'House' | 'Land' | 'Commercial';

export interface Attachment {
  uri: string;
  name: string;
}

export interface Property {
  id: string;
  name: string;
  kind: PropertyKind;
  location?: string;
  currency: CurrencyCode;
  boughtOn?: IsoDate;
  boughtMinor?: number;
  /** What it would sell for today, as the user estimates it. */
  valueMinor: number;
  /** Home loan still to pay; counts against net worth. */
  loanMinor?: number;
  photos: Attachment[];
  docs: Attachment[];
  notes?: string;
}

export type AssetKind = 'Gold' | 'Silver' | 'PF / PPF' | 'Crypto' | 'Insurance' | 'Other';

export const isMetal = (k: AssetKind): k is 'Gold' | 'Silver' => k === 'Gold' || k === 'Silver';

export interface OtherAsset {
  id: string;
  name: string;
  kind: AssetKind;
  currency: CurrencyCode;
  valueMinor: number;
  investedMinor?: number;
  boughtOn?: IsoDate;
  /** Gold and silver: weight in grams and purity key (24K, 22K, 999...). Value follows the daily rate. */
  grams?: number;
  purity?: string;
}

export type PartKey = 'accounts' | 'deposits' | 'sips' | 'stocks' | 'property' | 'metals' | 'other' | 'lent' | 'loans' | 'owed' | 'cards' | 'emis';

/** Settings key: the kinds of investment the user chose to leave out of the Invest total. Net worth always counts everything. */
export const COUNT_OFF_KEY = 'countOff';

export interface Part {
  key: PartKey;
  label: string;
  minor: number;
  tone: Tone;
}

export interface Breakdown {
  currency: CurrencyCode;
  assets: Part[];
  liabilities: Part[];
  assetsMinor: number;
  liabilitiesMinor: number;
  total: number;
}

export interface Holdings {
  deposits: readonly Deposit[];
  sips: readonly Sip[];
  stocks: readonly Stock[];
  properties: readonly Property[];
  assets: readonly OtherAsset[];
  people: readonly Person[];
  loans?: readonly Loan[];
}

/** Net worth for one currency, split by type. Bank and cash come from the ledger; everything
 *  else from what the user tracks. Parts that are zero are left out. Credit cards are not in
 *  `accountsMinor` (bank and cash only). What is owed on them comes in as `cardsOwedMinor` and is taken off the total. */
export function breakdown(currency: CurrencyCode, accountsMinor: number, h: Holdings, today: IsoDate, cardsOwedMinor = 0): Breakdown {
  const sum = <T>(list: readonly T[], f: (x: T) => number) => list.reduce((s, x) => s + f(x), 0);
  const mine = <T extends { currency: CurrencyCode }>(list: readonly T[]) => list.filter((x) => x.currency === currency);
  const deposits = mine(h.deposits).filter((d) => depositProgress(d, today).daysLeft >= 0 || d.autoRenew);
  const assets: Part[] = [
    { key: 'accounts', label: 'Bank and cash', minor: accountsMinor, tone: 'blue' },
    { key: 'deposits', label: 'Fixed deposits', minor: sum(deposits, (d) => depositHeld(d, today)), tone: 'teal' },
    { key: 'sips', label: 'Mutual funds', minor: sum(mine(h.sips), (s) => sipValue(s).value), tone: 'green' },
    {
      key: 'stocks',
      label: 'Stocks',
      minor: sum(
        h.stocks.filter((s) => MARKET_CURRENCY[s.market] === currency),
        (s) => stockValue(s).value.minor,
      ),
      tone: 'purple',
    },
    { key: 'property', label: 'Property', minor: sum(mine(h.properties), (p) => p.valueMinor), tone: 'orange' },
    {
      key: 'metals',
      label: 'Gold and silver',
      minor: sum(
        mine(h.assets).filter((a) => isMetal(a.kind)),
        (a) => a.valueMinor,
      ),
      tone: 'pink',
    },
    {
      key: 'other',
      label: 'Other assets',
      minor: sum(
        mine(h.assets).filter((a) => !isMetal(a.kind)),
        (a) => a.valueMinor,
      ),
      tone: 'gray',
    },
    {
      key: 'lent',
      label: 'Lent to others',
      minor: sum(
        h.people.filter((p) => p.direction === 'give' && p.money.currency === currency),
        (p) => outstanding(p).minor,
      ),
      tone: 'gray',
    },
  ].filter((p) => p.minor !== 0) as Part[];
  const liabilities: Part[] = [
    { key: 'emis', label: 'Card loans', minor: sum(mine(h.loans ?? []), (l) => outstandingMinor(l, today)), tone: 'red' },
    { key: 'cards', label: 'Credit cards', minor: cardsOwedMinor, tone: 'red' },
    { key: 'loans', label: 'Property loans', minor: sum(mine(h.properties), (p) => p.loanMinor ?? 0), tone: 'red' },
    {
      key: 'owed',
      label: 'You owe',
      minor: sum(
        h.people.filter((p) => p.direction === 'take' && p.money.currency === currency),
        (p) => outstanding(p).minor,
      ),
      tone: 'red',
    },
  ].filter((p) => p.minor > 0) as Part[];
  const assetsMinor = sum(assets, (p) => p.minor);
  const liabilitiesMinor = sum(liabilities, (p) => p.minor);
  return { currency, assets, liabilities, assetsMinor, liabilitiesMinor, total: assetsMinor - liabilitiesMinor };
}

/** Every currency the user holds anything in. */
export function currenciesHeld(accountCurrencies: readonly CurrencyCode[], h: Holdings): CurrencyCode[] {
  const all = new Set<CurrencyCode>(accountCurrencies);
  [...h.deposits, ...h.sips, ...h.properties, ...h.assets].forEach((x) => all.add(x.currency));
  h.stocks.forEach((s) => all.add(MARKET_CURRENCY[s.market]));
  return [...all];
}

export type History = Record<IsoDate, Partial<Record<CurrencyCode, number>>>;

/** Records today's totals, keeping the last 400 days. */
export function recordHistory(history: History, today: IsoDate, totals: Partial<Record<CurrencyCode, number>>): History {
  const next: History = { ...history, [today]: totals };
  const days = Object.keys(next).sort();
  for (const d of days.slice(0, Math.max(0, days.length - 400))) delete next[d as IsoDate];
  return next;
}

/** One currency's points, oldest first, for the trend chart. */
export const series = (history: History, currency: CurrencyCode): { date: IsoDate; minor: number }[] =>
  (Object.keys(history) as IsoDate[]).sort().flatMap((d) => (history[d]![currency] !== undefined ? [{ date: d, minor: history[d]![currency]! }] : []));
