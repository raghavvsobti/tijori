import { daysBetween, formatMoney, isEarning, isSpending, money, outstanding, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { depositProgress, type Deposit } from './investments';
import type { Person } from './persisted';

export interface CurrencyYear {
  currency: CurrencyCode;
  earnedMinor: number;
  /** Spending less refunds, never below zero. */
  spentMinor: number;
  /** Earned minus spent. Negative when more went out than came in. */
  savedMinor: number;
  /** Saved as a share of earned, rounded. Null with no earnings. */
  savedPct: number | null;
  /** Entries of the year that moved money (openings and balance fixes left out). */
  transactions: number;
  topCategory: { id: string; minor: number } | null;
  /** The month with the most spending, as YYYY-MM. */
  biggestMonth: { month: string; minor: number } | null;
  /** Days with no spending, counted from the first entry in this currency (or 1 January) to today
   *  (or 31 December). */
  noSpendDays: number;
  daysCounted: number;
}

export interface YearReview {
  year: number;
  /** The headline currency: the most earned, then the most entries. */
  main: CurrencyYear | null;
  /** The rest, same order. */
  others: CurrencyYear[];
  fdsMatured: number;
  friendsPaidBack: number;
}

const COUNTED = new Set<Entry['kind']>(['expense', 'income', 'transfer', 'refund', 'investment']);

/** Years with entries, newest first, always including this year. */
export function reviewYears(entries: readonly Entry[], today: IsoDate): number[] {
  const ys = new Set<number>([Number(today.slice(0, 4))]);
  for (const e of entries) ys.add(Number(e.occurredAt.slice(0, 4)));
  return [...ys].sort((a, b) => b - a);
}

function currencyYear(currency: CurrencyCode, all: readonly Entry[], year: number, today: IsoDate): CurrencyYear {
  const y = String(year);
  const mine = all.filter((e) => e.money.currency === currency);
  const inYear = mine.filter((e) => e.occurredAt.startsWith(y));
  let earned = 0;
  let spent = 0;
  let refunds = 0;
  let transactions = 0;
  const byCat = new Map<string, number>();
  const byMonth = new Map<string, number>();
  const spendDays = new Set<string>();
  for (const e of inYear) {
    if (COUNTED.has(e.kind)) transactions++;
    if (isEarning(e)) earned += e.money.minor;
    else if (isSpending(e)) {
      const m = -e.money.minor;
      spent += m;
      if (e.categoryId) byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + m);
      const mo = e.occurredAt.slice(0, 7);
      byMonth.set(mo, (byMonth.get(mo) ?? 0) + m);
      spendDays.add(e.occurredAt.slice(0, 10));
    } else if (e.kind === 'refund' && e.money.minor > 0) refunds += e.money.minor;
  }
  const spentNet = Math.max(0, spent - refunds);
  const saved = earned - spentNet;
  const top = <K>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  const cat = top(byCat);
  const month = top(byMonth);

  const firstEver = mine.reduce<string | null>((f, e) => (f === null || e.occurredAt < f ? e.occurredAt : f), null)?.slice(0, 10);
  const from = firstEver && firstEver > `${y}-01-01` ? firstEver : `${y}-01-01`;
  const to = today < `${y}-12-31` ? today : `${y}-12-31`;
  const daysCounted = firstEver && from <= to ? daysBetween(from, to) + 1 : 0;
  let busy = 0;
  for (const d of spendDays) if (d >= from && d <= to) busy++;

  return {
    currency,
    earnedMinor: earned,
    spentMinor: spentNet,
    savedMinor: saved,
    savedPct: earned > 0 ? Math.round((saved / earned) * 100) : null,
    transactions,
    topCategory: cat ? { id: cat[0], minor: cat[1] } : null,
    biggestMonth: month ? { month: month[0], minor: month[1] } : null,
    noSpendDays: daysCounted - busy,
    daysCounted,
  };
}

/** The year in numbers, per currency, from the ledger, deposits and give-and-take records. */
export function yearReview(input: { entries: readonly Entry[]; deposits: readonly Deposit[]; people: readonly Person[]; year: number; today: IsoDate }): YearReview {
  const { entries, deposits, people, year, today } = input;
  const y = String(year);
  const currencies = [...new Set(entries.filter((e) => e.occurredAt.startsWith(y)).map((e) => e.money.currency))];
  const list = currencies
    .map((c) => currencyYear(c, entries, year, today))
    .filter((c) => c.transactions > 0)
    .sort((a, b) => b.earnedMinor - a.earnedMinor || b.transactions - a.transactions || a.currency.localeCompare(b.currency));
  const fdsMatured = deposits.filter((d) => {
    const on = depositProgress(d, today).maturesOn;
    return on.startsWith(y) && on <= today;
  }).length;
  // Payments carry no date, so a settled loan counts in the year it was due, or in any year when it had no due date.
  const friendsPaidBack = people.filter((p) => p.direction === 'give' && p.payments.length > 0 && outstanding(p).minor <= 0 && (!p.dueOn || p.dueOn.startsWith(y))).length;
  return { year, main: list[0] ?? null, others: list.slice(1), fdsMatured, friendsPaidBack };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-03" as "March". */
export const monthLabel = (ym: string): string => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;

/** One line per extra: "$1,200.00 saved in USD", "2 FDs matured", "14 friends paid back". */
export function alsoThisYear(r: YearReview): string[] {
  const out = r.others.map((c) => `${formatMoney(money(Math.abs(c.savedMinor), c.currency))} ${c.savedMinor >= 0 ? 'saved' : 'overspent'} in ${c.currency}`);
  if (r.fdsMatured) out.push(`${r.fdsMatured} FD${r.fdsMatured === 1 ? '' : 's'} matured`);
  if (r.friendsPaidBack) out.push(`${r.friendsPaidBack} friend${r.friendsPaidBack === 1 ? '' : 's'} paid back`);
  return out;
}

/** The headline: "You saved AED 156,770.00" or "You spent AED 2,000.00 more than you earned". */
export function headline(c: CurrencyYear): string {
  const amt = formatMoney(money(Math.abs(c.savedMinor), c.currency));
  return c.savedMinor >= 0 ? `You saved ${amt}` : `You spent ${amt} more than you earned`;
}

/** Plain-text summary for sharing. */
export function reviewText(r: YearReview, categoryName: (id: string) => string): string {
  const lines = [`My ${r.year} with Tijori`];
  const c = r.main;
  if (c) {
    lines.push(headline(c) + (c.savedPct !== null && c.savedMinor >= 0 ? `, ${c.savedPct}% of what I earned in ${c.currency}.` : '.'));
    if (c.topCategory) lines.push(`Top category: ${categoryName(c.topCategory.id)} (${formatMoney(money(c.topCategory.minor, c.currency))})`);
    if (c.biggestMonth) lines.push(`Biggest month: ${monthLabel(c.biggestMonth.month)} (${formatMoney(money(c.biggestMonth.minor, c.currency))})`);
    lines.push(`No-spend days: ${c.noSpendDays}`);
    lines.push(`Transactions: ${c.transactions}`);
  }
  const also = alsoThisYear(r);
  if (also.length) lines.push(`Also: ${also.join(' · ')}`);
  return lines.join('\n');
}
