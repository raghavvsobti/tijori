import { addDays, addMonths, type Entry, type IsoDate } from '@tijori/core';
import type { UpcomingRow } from './upcoming';

export type RecapPeriod = 'day' | 'week' | 'month';

export interface Span {
  from: IsoDate;
  /** Last day, inclusive. */
  to: IsoDate;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dow = (d: IsoDate) => new Date(`${d}T00:00Z`).getUTCDay();
const short = (d: IsoDate) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

/** The day, the week (Monday to Sunday) or the calendar month that holds `anchor`. */
export function spanOf(period: RecapPeriod, anchor: IsoDate): Span {
  if (period === 'day') return { from: anchor, to: anchor };
  if (period === 'week') {
    const from = addDays(anchor, -((dow(anchor) + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  const from = `${anchor.slice(0, 7)}-01`;
  return { from, to: addDays(addMonths(from, 1), -1) };
}

/** The span before this one, for comparison. */
export function previousSpan(period: RecapPeriod, s: Span): Span {
  if (period === 'month') return spanOf('month', addMonths(s.from, -1));
  return spanOf(period, addDays(s.from, -1));
}

export function shiftAnchor(period: RecapPeriod, anchor: IsoDate, by: number): IsoDate {
  if (period === 'day') return addDays(anchor, by);
  if (period === 'week') return addDays(anchor, 7 * by);
  return addMonths(`${anchor.slice(0, 7)}-01`, by);
}

export function spanLabel(period: RecapPeriod, s: Span, today: IsoDate): string {
  if (period === 'day') return s.from === today ? 'Today' : s.from === addDays(today, -1) ? 'Yesterday' : short(s.from);
  if (period === 'week') return s.from <= today && today <= s.to ? 'This week' : `${short(s.from)} to ${short(s.to)}`;
  const m = `${MONTHS[Number(s.from.slice(5, 7)) - 1]} ${s.from.slice(0, 4)}`;
  return s.from.slice(0, 7) === today.slice(0, 7) ? `This month, ${m}` : m;
}

export interface CurrencyRecap {
  currency: string;
  spentMinor: number;
  inMinor: number;
  /** Spent in the span before, same length. */
  prevSpentMinor: number;
  count: number;
  topCategories: { categoryId: string | undefined; minor: number }[];
  biggest?: Entry;
}

export interface Recap {
  span: Span;
  currencies: CurrencyRecap[];
  /** What is due from today, and anything overdue: 7 days ahead for a day or week recap, 30 for a month. */
  coming: UpcomingRow[];
  comingDays: number;
}

const inSpan = (e: Entry, s: Span) => {
  const d = e.occurredAt.slice(0, 10);
  return d >= s.from && d <= s.to;
};

/** Spending, money in, top categories, the biggest spend and what comes next, per currency. Spending counts expenses only, as on Home. */
export function recapOf(entries: readonly Entry[], period: RecapPeriod, anchor: IsoDate, upcoming: readonly UpcomingRow[], today: IsoDate): Recap {
  const span = spanOf(period, anchor);
  const prev = previousSpan(period, span);
  const by = new Map<string, CurrencyRecap>();
  const cats = new Map<string, Map<string | undefined, number>>();
  const get = (c: string) => {
    if (!by.has(c)) by.set(c, { currency: c, spentMinor: 0, inMinor: 0, prevSpentMinor: 0, count: 0, topCategories: [] });
    return by.get(c)!;
  };
  for (const e of entries) {
    const c = e.money.currency;
    if (e.kind === 'expense' && inSpan(e, prev)) get(c).prevSpentMinor += Math.abs(e.money.minor);
    if (!inSpan(e, span)) continue;
    if (e.kind === 'expense') {
      const r = get(c);
      const amt = Math.abs(e.money.minor);
      r.spentMinor += amt;
      r.count++;
      if (!r.biggest || amt > Math.abs(r.biggest.money.minor)) r.biggest = e;
      if (!cats.has(c)) cats.set(c, new Map());
      const m = cats.get(c)!;
      m.set(e.categoryId, (m.get(e.categoryId) ?? 0) + amt);
    } else if (e.kind === 'income' && e.money.minor > 0) {
      get(c).inMinor += e.money.minor;
    }
  }
  for (const [c, m] of cats) {
    get(c).topCategories = [...m.entries()]
      .map(([categoryId, minor]) => ({ categoryId, minor }))
      .sort((a, b) => b.minor - a.minor)
      .slice(0, 4);
  }
  const currencies = [...by.values()].filter((r) => r.spentMinor || r.inMinor || r.prevSpentMinor).sort((a, b) => b.spentMinor - a.spentMinor);
  const comingDays = period === 'month' ? 30 : 7;
  const end = addDays(today, comingDays);
  const coming = upcoming.filter((u) => u.overdue || (u.on >= today && u.on <= end));
  return { span, currencies, coming, comingDays };
}

/** Change against the span before, in whole percent. Null when there was nothing before. */
export function changePct(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}
