import { addDays, type Entry, type IsoDate } from '@tijori/core';
import { spanOf } from './recap';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Spending per day, Monday to Sunday of this week, in one currency. Expenses only, as on Home. */
export function weekSpend(entries: readonly Entry[], currency: string, today: IsoDate): { labels: string[]; names: string[]; values: number[]; todayIndex: number } {
  const { from } = spanOf('week', today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const values = days.map(() => 0);
  for (const e of entries) {
    if (e.kind !== 'expense' || e.money.currency !== currency) continue;
    const i = days.indexOf(e.occurredAt.slice(0, 10));
    if (i >= 0) values[i]! += Math.abs(e.money.minor);
  }
  const dow = (d: IsoDate) => new Date(`${d}T00:00Z`).getUTCDay();
  return {
    labels: days.map((d) => DAY[dow(d)]!),
    names: days.map((d) => `${DAY[dow(d)]} ${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}${d === today ? ' · today' : ''}`),
    values,
    todayIndex: days.indexOf(today),
  };
}

/** This month's spending by category in one currency, biggest first. Past `top`, the rest join one "other" slice. */
export function monthByCategory(entries: readonly Entry[], currency: string, today: IsoDate, top = 5): { categoryId: string | undefined; minor: number; rest?: boolean }[] {
  const month = today.slice(0, 7);
  const by = new Map<string | undefined, number>();
  for (const e of entries) {
    if (e.kind !== 'expense' || e.money.currency !== currency || !e.occurredAt.startsWith(month)) continue;
    by.set(e.categoryId, (by.get(e.categoryId) ?? 0) + Math.abs(e.money.minor));
  }
  const list = [...by.entries()].map(([categoryId, minor]) => ({ categoryId, minor })).sort((a, b) => b.minor - a.minor);
  if (list.length <= top) return list;
  const rest = list.slice(top - 1).reduce((s, x) => s + x.minor, 0);
  return [...list.slice(0, top - 1), { categoryId: undefined, minor: rest, rest: true }];
}
