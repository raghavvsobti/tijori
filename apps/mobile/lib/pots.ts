import { addDays, addMonths, daysBetween, type Account, type Entry, type IsoDate } from '@tijori/core';

export const POTS_KEY = 'pots';

/** How a savings pot pays. Liv Goal: daily closing balance × rate × days / 360, paid on the 1st. */
export interface PotSetting {
  ratePct: number;
  /** Days in the bank's year: Liv uses 360. */
  basis: 360 | 365;
  /** The bank account money moves through. SMS on it that name the pot become transfers. */
  parentId?: string;
  /** Words in the bank's SMS that mark a move to or from this pot. Empty means goal and pot words. */
  keywords?: string[];
}
export type PotSettings = Record<string, PotSetting>;

export const DEFAULT_POT: PotSetting = { ratePct: 4, basis: 360 };

export const potSetting = (all: PotSettings, id: string): PotSetting => ({ ...DEFAULT_POT, ...all[id] });

/** The pot links the SMS pipeline needs. */
export function potLinks(accounts: readonly Account[], all: PotSettings): { potId: string; parentId: string; keywords?: string[] }[] {
  return accounts.flatMap((a) => {
    const s = all[a.id];
    if (a.kind !== 'pot') return [];
    const parentId = s?.parentId ?? guessParent(a, accounts)?.id;
    if (!parentId) return [];
    return [{ potId: a.id, parentId, ...(s?.keywords?.length ? { keywords: s.keywords } : {}) }];
  });
}

const firstWord = (s: string) => s.trim().split(/\s+/)[0]!.toLowerCase();

/** A pot nobody linked yet: the bank in the same currency whose name starts the same, such as Liv for "Liv Goal". */
export function guessParent(pot: Account, accounts: readonly Account[]): Account | undefined {
  const banks = accounts.filter((b) => b.kind === 'bank' && b.currency === pot.currency && firstWord(b.institution) === firstWord(pot.institution));
  return banks.length === 1 ? banks[0] : undefined;
}

/** End-of-day balance for every day from `from` to `to`, both included. */
export function dailyBalances(entries: readonly Entry[], accountId: string, from: IsoDate, to: IsoDate): { day: IsoDate; minor: number }[] {
  const mine = entries.filter((e) => e.accountId === accountId).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  let bal = 0;
  let i = 0;
  while (i < mine.length && mine[i]!.occurredAt.slice(0, 10) < from) bal += mine[i++]!.money.minor;
  const out: { day: IsoDate; minor: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    while (i < mine.length && mine[i]!.occurredAt.slice(0, 10) <= d) bal += mine[i++]!.money.minor;
    out.push({ day: d, minor: bal });
  }
  return out;
}

const dayInterest = (minor: number, s: PotSetting) => (Math.max(0, minor) * s.ratePct) / 100 / s.basis;

export interface PotEstimate {
  /** Earned from the 1st to the end of today. */
  soFarMinor: number;
  /** Earned by the month end if the balance stays as it is now. */
  monthEndMinor: number;
  /** The day it is paid: the last day of this month. */
  paidOn: IsoDate;
  daysLeft: number;
  /** A year at today's balance. */
  yearMinor: number;
  /** What last month earned, to check against what the bank paid. */
  lastMonthMinor: number;
}

export function estimatePot(entries: readonly Entry[], accountId: string, s: PotSetting, today: IsoDate): PotEstimate {
  const start = `${today.slice(0, 7)}-01`;
  const next = addMonths(start, 1);
  const end = addDays(next, -1);
  const days = dailyBalances(entries, accountId, start, today);
  const soFar = days.reduce((sum, d) => sum + dayInterest(d.minor, s), 0);
  const now = days[days.length - 1]?.minor ?? 0;
  const daysLeft = daysBetween(today, end);
  const lastStart = addMonths(start, -1);
  const last = dailyBalances(entries, accountId, lastStart, addDays(start, -1)).reduce((sum, d) => sum + dayInterest(d.minor, s), 0);
  return {
    soFarMinor: Math.round(soFar),
    monthEndMinor: Math.round(soFar + dayInterest(now, s) * daysLeft),
    paidOn: end,
    daysLeft,
    yearMinor: Math.round((Math.max(0, now) * s.ratePct) / 100),
    lastMonthMinor: Math.round(last),
  };
}

/** Interest actually paid into the pot between two dates. */
export function interestPaid(entries: readonly Entry[], accountId: string, from: IsoDate, to: IsoDate): number {
  return entries.filter((e) => e.accountId === accountId && e.kind === 'income' && e.occurredAt.slice(0, 10) >= from && e.occurredAt.slice(0, 10) <= to).reduce((s, e) => s + e.money.minor, 0);
}
