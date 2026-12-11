import { addDays, isSpending, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import type { Budget } from './persisted';

/** This month so far against the same days of last month, per currency and per category. */
export interface MonthCompare {
  currency: CurrencyCode;
  nowMinor: number;
  beforeMinor: number;
  rows: { categoryId: string; nowMinor: number; beforeMinor: number }[];
}

const monthOf = (day: string) => day.slice(0, 7);

function lastMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function monthCompare(entries: readonly Entry[], today: IsoDate): MonthCompare[] {
  const month = monthOf(today);
  const prev = lastMonth(month);
  const upTo = today.slice(8, 10);
  const out = new Map<string, MonthCompare>();
  for (const e of entries) {
    if (!isSpending(e)) continue;
    const day = e.occurredAt.slice(0, 10);
    const m = monthOf(day);
    const isNow = m === month && day <= today;
    const isBefore = m === prev && day.slice(8, 10) <= upTo;
    if (!isNow && !isBefore) continue;
    const cur = e.money.currency;
    const g = out.get(cur) ?? { currency: cur, nowMinor: 0, beforeMinor: 0, rows: [] };
    out.set(cur, g);
    const id = e.categoryId ?? 'uncategorized';
    let row = g.rows.find((r) => r.categoryId === id);
    if (!row) g.rows.push((row = { categoryId: id, nowMinor: 0, beforeMinor: 0 }));
    const amount = -e.money.minor;
    if (isNow) {
      g.nowMinor += amount;
      row.nowMinor += amount;
    } else {
      g.beforeMinor += amount;
      row.beforeMinor += amount;
    }
  }
  const list = [...out.values()];
  for (const g of list) g.rows.sort((a, b) => Math.max(b.nowMinor, b.beforeMinor) - Math.max(a.nowMinor, a.beforeMinor));
  return list.sort((a, b) => b.nowMinor + b.beforeMinor - (a.nowMinor + a.beforeMinor));
}

/** "+18%", "-40%", "New" when there was nothing before, "" when both are zero. */
export function changeLabel(nowMinor: number, beforeMinor: number): string {
  if (beforeMinor <= 0) return nowMinor > 0 ? 'New' : '';
  const pct = Math.round(((nowMinor - beforeMinor) / beforeMinor) * 100);
  return pct === 0 ? 'Same' : `${pct > 0 ? '+' : ''}${pct}%`;
}

/** Rounds up to a number that is easy to remember: steps of 10, 50, 100 or 500 in whole units. */
export function roundUpNice(minor: number): number {
  const whole = minor / 100;
  const step = whole <= 100 ? 10 : whole <= 1000 ? 50 : whole <= 5000 ? 100 : 500;
  return Math.ceil(whole / step) * step * 100;
}

export interface BudgetIdea {
  categoryId: string;
  /** What a month in this category costs on average. */
  usualMinor: number;
  /** The limit on offer: the usual month, rounded up. */
  limitMinor: number;
}

/**
 * Budgets worth setting, from what was really spent. Looks at the last three full months. With no full month on record
 * it uses the last 30 days. Leaves out categories that already have a budget, and spending with no category.
 */
export function budgetIdeas(entries: readonly Entry[], budgets: readonly Budget[], currency: CurrencyCode, today: IsoDate, max = 4): BudgetIdea[] {
  const month = monthOf(today);
  const months = [lastMonth(month), lastMonth(lastMonth(month)), lastMonth(lastMonth(lastMonth(month)))];
  const taken = new Set(budgets.filter((b) => b.currency === currency && b.limitMinor > 0).map((b) => b.categoryId));
  const full = new Map<string, number>();
  const recent = new Map<string, number>();
  const seenMonths = new Set<string>();
  const from30 = addDays(today, -29);
  for (const e of entries) {
    if (!isSpending(e) || e.money.currency !== currency || !e.categoryId || e.categoryId === 'uncategorized' || taken.has(e.categoryId)) continue;
    const day = e.occurredAt.slice(0, 10);
    const amount = -e.money.minor;
    if (months.includes(monthOf(day))) {
      seenMonths.add(monthOf(day));
      full.set(e.categoryId, (full.get(e.categoryId) ?? 0) + amount);
    }
    if (day >= from30 && day <= today) recent.set(e.categoryId, (recent.get(e.categoryId) ?? 0) + amount);
  }
  const useFull = seenMonths.size > 0;
  const src = useFull ? full : recent;
  const div = useFull ? seenMonths.size : 1;
  return [...src.entries()]
    .map(([categoryId, sum]) => ({ categoryId, usualMinor: Math.round(sum / div) }))
    .filter((r) => r.usualMinor > 0)
    .sort((a, b) => b.usualMinor - a.usualMinor)
    .slice(0, max)
    .map((r) => ({ ...r, limitMinor: roundUpNice(r.usualMinor) }));
}

/** What was spent in a list of entries, when they share one currency. Null with mixed currencies or no spending. */
export function spentInRows(rows: readonly Entry[]): { minor: number; currency: CurrencyCode } | null {
  let minor = 0;
  let currency: CurrencyCode | null = null;
  for (const e of rows) {
    if (!isSpending(e)) continue;
    if (currency && currency !== e.money.currency) return null;
    currency = e.money.currency;
    minor += -e.money.minor;
  }
  return currency && minor > 0 ? { minor, currency } : null;
}

/**
 * Where a budget is heading. At the pace so far, `crossDay` is the day of the month the limit runs out, or null when
 * the month ends inside the limit. `endMinor` is what the month would cost at this pace.
 */
export function budgetPace(spentMinor: number, limitMinor: number, dayOfMonth: number, daysInMonth: number): { endMinor: number; crossDay: number | null } {
  if (spentMinor <= 0 || dayOfMonth <= 0) return { endMinor: 0, crossDay: null };
  const perDay = spentMinor / dayOfMonth;
  const endMinor = Math.round(perDay * daysInMonth);
  if (spentMinor >= limitMinor || endMinor <= limitMinor) return { endMinor, crossDay: null };
  return { endMinor, crossDay: Math.min(daysInMonth, Math.max(dayOfMonth + 1, Math.ceil(limitMinor / perDay))) };
}
