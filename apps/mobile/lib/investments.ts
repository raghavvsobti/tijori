import { dayMonthYear } from './calendar';
import { addDays, addMonths, daysBetween, fdMaturity, holdingValue, money, rdMaturity, type CurrencyCode, type DepositType, type IsoDate, type Maturity, type Money } from '@tijori/core';

export const DEPOSITS_KEY = 'deposits';
export const SIPS_KEY = 'sips';
export const STOCKS_KEY = 'stocks';

export interface Deposit {
  id: string;
  bank: string;
  kind: 'FD' | 'RD';
  type: DepositType;
  currency: CurrencyCode;
  /** FD: the amount put in. RD: the monthly instalment. */
  amountMinor: number;
  ratePct: number;
  startOn: IsoDate;
  termMonths: number;
  /** Extra days on top of the months (FD only), for terms like 1 year 5 months 10 days. */
  termDays?: number;
  autoRenew: boolean;
  /** Days before maturity to send a reminder. */
  remindDays: number;
  /** Last 4 digits of the deposit number, when it came from a bank message. */
  ref?: string;
}

export interface Sip {
  id: string;
  name: string;
  platform?: string;
  currency: CurrencyCode;
  monthlyMinor: number;
  /** Day of the month the instalment goes out (1 to 28). */
  day: number;
  startOn: IsoDate;
  investedMinor: number;
  /** Latest value from the app or statement; empty until the user types it. */
  valueMinor?: number;
  /** Funds from a CAS or a broker: the fund's ISIN and units, so the value follows the daily NAV. */
  isin?: string;
  units?: number;
  source?: HoldingSource;
  /** AMFI scheme code, NAV and its date, and the NAV before it (for the day's change). */
  schemeCode?: string;
  nav?: number;
  navDate?: string;
  prevNav?: number;
}

/** Where a holding came from. Manual ones the user typed; the rest each sync replaces. */
export type HoldingSource = 'manual' | 'cas' | 'zerodha' | 'groww';

export type Market = 'India' | 'US' | 'UAE';
export const MARKET_CURRENCY: Record<Market, CurrencyCode> = { India: 'INR', US: 'USD', UAE: 'AED' };

export interface Stock {
  id: string;
  symbol: string;
  market: Market;
  units: number;
  investedMinor: number;
  /** Latest price per share: fetched daily, or typed by the user. */
  priceMinor: number;
  /** When priceMinor was last fetched (local YYYY-MM-DDTHH:mm); absent for a typed price. */
  priceAt?: string;
  isin?: string;
  /** Yesterday's close in minor units, for the day's change. */
  prevCloseMinor?: number;
  /** Company name, when it came from a statement or a broker. */
  name?: string;
  source?: HoldingSource;
}

/** The day the deposit matures. */
export const depositEnd = (d: Deposit): IsoDate => addDays(addMonths(d.startOn, d.termMonths), d.kind === 'FD' ? (d.termDays ?? 0) : 0);

/** The term in years, for interest maths. */
export const termYears = (d: Deposit): number => d.termMonths / 12 + (d.kind === 'FD' ? (d.termDays ?? 0) / 365 : 0);

/** Split a count of months into years and months. */
export const splitMonths = (total: number): { years: number; months: number } => ({ years: Math.floor(total / 12), months: total % 12 });

/** "1 year 5 months 10 days", leaving out parts that are zero. */
export function termLabel(d: Pick<Deposit, 'termMonths' | 'termDays'>): string {
  const { years, months } = splitMonths(d.termMonths);
  const days = d.termDays ?? 0;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(years, 'year'), part(months, 'month'), part(days, 'day')].filter(Boolean).join(' ') || '0 days';
}

export function depositMaturity(d: Deposit): Maturity {
  return d.kind === 'RD'
    ? rdMaturity({ monthly: money(d.amountMinor, d.currency), ratePct: d.ratePct, startOn: d.startOn, termMonths: d.termMonths, type: d.type })
    : fdMaturity({ principal: money(d.amountMinor, d.currency), ratePct: d.ratePct, compoundingPerYear: 4, startOn: d.startOn, termMonths: d.termMonths, ...(d.termDays ? { termDays: d.termDays } : {}), type: d.type });
}

/** What the deposit holds today: FD principal, or RD instalments paid so far. */
export function depositHeld(d: Deposit, today: IsoDate): number {
  if (d.kind === 'FD') return d.amountMinor;
  const months = Math.max(0, Math.min(d.termMonths, Math.floor(daysBetween(d.startOn, today) / 30.44) + 1));
  return d.amountMinor * months;
}

/**
 * The term running today. A deposit that renews by itself starts a new term of the same length on the day the
 * last one ended; an FD carries its maturity value into the next term. Others stay on their one term.
 */
export function depositNow(d: Deposit, today: IsoDate): { term: Deposit; renewals: number } {
  let term = d;
  let renewals = 0;
  while (d.autoRenew && d.termMonths + (d.termDays ?? 0) > 0 && depositEnd(term) < today && renewals < 600) {
    const next = depositEnd(term);
    term = { ...term, startOn: next, ...(d.kind === 'FD' ? { amountMinor: depositMaturity(term).maturityValue.minor } : {}) };
    renewals++;
  }
  return { term, renewals };
}

export function depositProgress(d: Deposit, today: IsoDate): { pct: number; daysLeft: number; maturesOn: IsoDate; renewals: number } {
  const { term, renewals } = depositNow(d, today);
  const maturesOn = depositEnd(term);
  const total = Math.max(1, daysBetween(term.startOn, maturesOn));
  const done = Math.min(total, Math.max(0, daysBetween(term.startOn, today)));
  return { pct: Math.round((done / total) * 100), daysLeft: daysBetween(today, maturesOn), maturesOn, renewals };
}

/** The term ended and the bank did not renew it: the money left the deposit, so it no longer counts as invested. */
export const depositFinished = (d: Deposit, today: IsoDate): boolean => !d.autoRenew && depositEnd(d) < today;

/** Deposits that still hold money. */
export const activeDeposits = (list: readonly Deposit[], today: IsoDate): Deposit[] => list.filter((d) => !depositFinished(d, today));

export function sipValue(s: Sip): { value: number; gain: number; gainPct: number } {
  const value = s.valueMinor ?? s.investedMinor;
  const gain = value - s.investedMinor;
  return { value, gain, gainPct: s.investedMinor ? (gain / s.investedMinor) * 100 : 0 };
}

/** Next instalment date on or after today. */
export function nextSipDate(s: Sip, today: IsoDate): IsoDate {
  const ym = today.slice(0, 8);
  const day = String(Math.min(28, Math.max(1, s.day))).padStart(2, '0');
  const thisMonth = `${ym}${day}`;
  const first = thisMonth >= today ? thisMonth : addMonths(thisMonth, 1);
  return first < s.startOn ? s.startOn : first;
}

export function stockValue(s: Stock): { value: Money; gain: Money; gainPct: number } {
  return holdingValue({ units: s.units, invested: money(s.investedMinor, MARKET_CURRENCY[s.market]) }, money(s.priceMinor, MARKET_CURRENCY[s.market]));
}

/** Everything invested, per currency: deposits held today, SIP values, stock values. */
export function investedByCurrency(deposits: readonly Deposit[], sips: readonly Sip[], stocks: readonly Stock[], today: IsoDate): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (c: string, m: number) => void (out[c] = (out[c] ?? 0) + m);
  activeDeposits(deposits, today).forEach((d) => add(d.currency, depositHeld(d, today)));
  sips.forEach((s) => add(s.currency, sipValue(s).value));
  stocks.forEach((s) => add(MARKET_CURRENCY[s.market], stockValue(s).value.minor));
  return out;
}

export interface Reminder {
  id: string;
  /** Local date and time, YYYY-MM-DDTHH:mm. */
  at: string;
  title: string;
  text: string;
}

const fmt = (minor: number, c: CurrencyCode) => {
  const m = money(minor, c);
  return `${c} ${(m.minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
};

/** Reminders to schedule on the phone: each deposit some days before maturity and on the day,
 *  each SIP the day before its next instalment. Only future ones. */
export function remindersFor(deposits: readonly Deposit[], sips: readonly Sip[], now: string): Reminder[] {
  const today = now.slice(0, 10);
  const out: Reminder[] = [];
  for (const d of deposits) {
    const m = depositMaturity(depositNow(d, today).term);
    const what = `${d.bank} ${d.kind} of ${fmt(d.amountMinor, d.currency)}${d.kind === 'RD' ? '/month' : ''}`;
    const verb = d.autoRenew ? 'renews' : 'matures';
    if (d.remindDays > 0)
      out.push({
        id: `dep-${d.id}-early`,
        at: `${addDays(m.maturesOn, -d.remindDays)}T09:00`,
        title: `${d.kind} ${verb} in ${d.remindDays} day${d.remindDays === 1 ? '' : 's'}`,
        text: `${what} ${verb} on ${dayMonthYear(m.maturesOn)}. ${fmt(m.maturityValue.minor, d.currency)} at maturity.`,
      });
    out.push({ id: `dep-${d.id}-day`, at: `${m.maturesOn}T09:00`, title: `${d.kind} ${verb} today`, text: `${what}: ${fmt(m.maturityValue.minor, d.currency)}. ${d.autoRenew ? 'Check the new rate.' : 'Decide where the money goes.'}` });
  }
  for (const s of sips) {
    if (!(s.monthlyMinor > 0)) continue;
    const next = nextSipDate(s, today);
    out.push({ id: `sip-${s.id}`, at: `${addDays(next, -1)}T19:00`, title: `SIP tomorrow: ${s.name}`, text: `${fmt(s.monthlyMinor, s.currency)} goes out on ${dayMonthYear(next)}. Keep the balance ready.` });
  }
  return out.filter((r) => r.at > now).sort((a, b) => a.at.localeCompare(b.at));
}

export interface UpcomingItem {
  id: string;
  on: IsoDate;
  title: string;
  meta: string;
  kind: 'deposit' | 'sip';
}

/** For Home: deposits maturing within 30 days, SIPs going out within 7. */
export function upcomingInvestments(deposits: readonly Deposit[], sips: readonly Sip[], today: IsoDate): UpcomingItem[] {
  const items: UpcomingItem[] = [];
  for (const d of deposits) {
    const p = depositProgress(d, today);
    if (p.daysLeft >= 0 && p.daysLeft <= 30)
      items.push({
        id: d.id,
        on: p.maturesOn,
        kind: 'deposit',
        title: `${d.bank} ${d.kind} ${d.autoRenew ? 'renews' : 'matures'}`,
        meta: p.daysLeft === 0 ? 'Today' : `In ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} · ${dayMonthYear(p.maturesOn)}`,
      });
  }
  for (const s of sips) {
    if (!(s.monthlyMinor > 0)) continue;
    const next = nextSipDate(s, today);
    const n = daysBetween(today, next);
    if (n <= 7) items.push({ id: s.id, on: next, kind: 'sip', title: `SIP · ${s.name}`, meta: n === 0 ? 'Today' : `In ${n} day${n === 1 ? '' : 's'} · ${dayMonthYear(next)}` });
  }
  return items.sort((a, b) => a.on.localeCompare(b.on));
}
