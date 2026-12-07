import type { Account, Category, CurrencyCode, Entry } from '@tijori/core';
import { accountLabel, categoryName } from './present';

/** Which side of the ledger a search looks at. */
export type Scope = 'all' | 'out' | 'in';

export interface ParsedQuery {
  /** Lower-cased words that must each appear in the entry's text (or match its amount). */
  terms: string[];
  /** "in" or "out" typed as a word narrows the results like the scope chips do. */
  direction?: 'in' | 'out';
  /** ">100" and "<50": amount bounds in major units, compared to the absolute amount. */
  min?: number;
  max?: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const AMOUNT = /^\d[\d,]*(\.\d{0,2})?$/;

/** Splits what the user typed into words, an in/out filter and amount bounds. */
export function parseQuery(text: string): ParsedQuery {
  const out: ParsedQuery = { terms: [] };
  for (const raw of text.trim().toLowerCase().split(/\s+/)) {
    if (!raw) continue;
    if (raw === 'in' || raw === 'out') {
      out.direction = raw;
      continue;
    }
    const bound = /^([<>])=?(\d[\d,]*(?:\.\d+)?)$/.exec(raw);
    if (bound) {
      const n = Number(bound[2]!.replace(/,/g, ''));
      if (bound[1] === '>') out.min = n;
      else out.max = n;
      continue;
    }
    out.terms.push(raw);
  }
  return out;
}

/** True when a typed number names this amount: "142" matches 142.30 and 142.00, "142.3" and
 *  "142.30" match only 142.30, "1,250" matches 1,250.xx. Minor units are 2 digits for every
 *  supported currency. */
export function amountMatches(term: string, minor: number): boolean {
  if (!AMOUNT.test(term)) return false;
  const clean = term.replace(/,/g, '');
  const abs = Math.abs(minor);
  const [whole, frac] = clean.split('.');
  if (Number(whole) !== Math.floor(abs / 100)) return false;
  if (frac === undefined || frac === '') return true;
  return Number(frac.padEnd(2, '0')) === abs % 100;
}

const KIND_WORDS: Record<string, string> = {
  expense: 'expense spent',
  income: 'income received',
  transfer: 'transfer',
  refund: 'refund',
  investment: 'investment',
  adjustment: 'balance update',
  opening: 'opening',
};

/** Everything a word can match on: merchant, note, category, account, kind and currency. */
export function haystack(e: Entry, categories: Category[], accounts: Account[]): string {
  const account = accounts.find((a) => a.id === e.accountId);
  return [e.merchant, e.note, categoryName(categories, e.categoryId), account ? accountLabel(account) : undefined, account?.institution, KIND_WORDS[e.kind], e.money.currency]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export const isIn = (e: Entry): boolean => e.money.minor > 0;

/** Entries matching the query and scope, newest first. Opening balances never show, as in Activity. */
export function searchEntries(entries: Entry[], query: string, scope: Scope, categories: Category[], accounts: Account[]): Entry[] {
  const q = parseQuery(query);
  if (!q.terms.length && !q.direction && q.min === undefined && q.max === undefined) return [];
  const direction = scope !== 'all' ? scope : q.direction;
  return entries
    .filter((e) => {
      if (e.kind === 'opening') return false;
      if (direction === 'in' && !isIn(e)) return false;
      if (direction === 'out' && isIn(e)) return false;
      const major = Math.abs(e.money.minor) / 100;
      if (q.min !== undefined && !(major > q.min)) return false;
      if (q.max !== undefined && !(major < q.max)) return false;
      const text = haystack(e, categories, accounts);
      const words = [e.merchant, e.note].filter(Boolean).join(' ').toLowerCase();
      const last4 = accounts.find((a) => a.id === e.accountId)?.last4;
      // A number is an amount, a card's last 4, or part of the merchant or note. It does not match
      // inside a card number, so "142" does not find every payment on card ••1420.
      return q.terms.every((t) => (AMOUNT.test(t) ? amountMatches(t, e.money.minor) || t === last4 || words.includes(t) : text.includes(t)));
    })
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export interface Totals {
  count: number;
  /** Positive minor units per currency. Transfers between own accounts are left out. */
  in: Partial<Record<CurrencyCode, number>>;
  out: Partial<Record<CurrencyCode, number>>;
}

export function totalsOf(entries: Entry[]): Totals {
  const t: Totals = { count: entries.length, in: {}, out: {} };
  for (const e of entries) {
    if (e.kind === 'transfer' || e.money.minor === 0) continue;
    const side = e.money.minor > 0 ? t.in : t.out;
    side[e.money.currency] = (side[e.money.currency] ?? 0) + Math.abs(e.money.minor);
  }
  return t;
}

/** "December 2026" for a `YYYY-MM-...` timestamp. */
export const monthLabel = (occurredAt: string): string => `${MONTHS[Number(occurredAt.slice(5, 7)) - 1]} ${occurredAt.slice(0, 4)}`;

/** Groups entries (already newest first) by calendar month, keeping order. */
export function groupByMonth<T extends { occurredAt: string }>(items: T[]): { month: string; rows: T[] }[] {
  const out: { month: string; rows: T[] }[] = [];
  for (const it of items) {
    const month = monthLabel(it.occurredAt);
    const last = out[out.length - 1];
    if (last && last.month === month) last.rows.push(it);
    else out.push({ month, rows: [it] });
  }
  return out;
}
