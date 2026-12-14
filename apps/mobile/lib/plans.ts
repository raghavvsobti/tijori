import { budgetStatus, isOverdue, money, outstanding, parseAmount, type BudgetStatus, type CurrencyCode, type Entry, type StatementLine } from '@tijori/core';
import type { Budget, Person } from './persisted';

const two = (n: number) => String(n).padStart(2, '0');
export const todayIso = (d = new Date()): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const daysLeftInMonth = (d = new Date()): number => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate();

/** This month's spend in one category and currency, positive minor units. */
export function spentIn(entries: readonly Entry[], categoryId: string, currency: CurrencyCode, now = new Date()): number {
  const month = todayIso(now).slice(0, 7);
  return entries.filter((e) => e.kind === 'expense' && e.categoryId === categoryId && e.money.currency === currency && e.occurredAt.startsWith(month)).reduce((s, e) => s + Math.abs(e.money.minor), 0);
}

export interface BudgetRow extends BudgetStatus {
  categoryId: string;
  spent: number;
  limit: number;
}

export function budgetRows(budgets: readonly Budget[], entries: readonly Entry[], currency: CurrencyCode, now = new Date()): BudgetRow[] {
  return budgets
    .filter((b) => b.currency === currency && b.limitMinor > 0)
    .map((b) => {
      const spent = spentIn(entries, b.categoryId, currency, now);
      return { categoryId: b.categoryId, spent, limit: b.limitMinor, ...budgetStatus(money(spent, currency), money(b.limitMinor, currency)) };
    })
    .sort((a, b) => b.pct - a.pct);
}

/** Spending this month in categories that have no budget in this currency, biggest first. A new category shows up here the moment it is used. */
export function unbudgetedRows(budgets: readonly Budget[], entries: readonly Entry[], currency: CurrencyCode, now = new Date()): { categoryId: string; spent: number }[] {
  const month = todayIso(now).slice(0, 7);
  const covered = new Set(budgets.filter((b) => b.currency === currency && b.limitMinor > 0).map((b) => b.categoryId));
  const by = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== 'expense' || e.money.currency !== currency || !e.occurredAt.startsWith(month)) continue;
    const id = e.categoryId ?? 'uncategorized';
    if (covered.has(id)) continue;
    by.set(id, (by.get(id) ?? 0) + Math.abs(e.money.minor));
  }
  return [...by]
    .map(([categoryId, spent]) => ({ categoryId, spent }))
    .filter((r) => r.spent > 0)
    .sort((a, b) => b.spent - a.spent);
}

export function budgetTotal(rows: readonly BudgetRow[]): { spent: number; limit: number; pct: number } {
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  const limit = rows.reduce((s, r) => s + r.limit, 0);
  return { spent, limit, pct: limit ? Math.round((spent / limit) * 100) : 0 };
}

/** Pasted statement text, one line each: date, description, amount. Dates as YYYY-MM-DD or
 *  DD/MM/YYYY; a spend can be negative or a plain number with "Dr". Returns lines plus the rows it
 *  could not read. */
export function parseStatement(text: string, currency: CurrencyCode): { lines: StatementLine[]; skipped: string[] } {
  const lines: StatementLine[] = [];
  const skipped: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((row, i) => {
      const cells = row.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cells.length < 3) return void skipped.push(row);
      const [rawDate, ...rest] = cells;
      const rawAmount = rest.pop()!;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate!) ? rawDate! : /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.test(rawDate!) ? rawDate!.replace(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/, (_, d, m, y) => `${y}-${two(+m)}-${two(+d)}`) : null;
      const debit = /dr$/i.test(rawAmount) || rawAmount.startsWith('-');
      const clean = rawAmount
        .replace(/dr$|cr$/i, '')
        .replace(/^-/, '')
        .trim();
      let amount;
      try {
        amount = parseAmount(clean, currency);
      } catch {
        amount = null;
      }
      if (!date || !amount) return void skipped.push(row);
      lines.push({ id: `line_${i}`, date, description: rest.join(' '), amount: money(debit ? -amount.minor : amount.minor, currency) });
    });
  return { lines, skipped };
}

/** Totals still open, per direction and currency. */
export function openTotals(people: readonly Person[]): { give: Record<string, number>; take: Record<string, number> } {
  const out = { give: {} as Record<string, number>, take: {} as Record<string, number> };
  for (const p of people) {
    const left = outstanding(p).minor;
    if (left <= 0) continue;
    const side = out[p.direction];
    side[p.money.currency] = (side[p.money.currency] ?? 0) + left;
  }
  return out;
}

export const personOverdue = (p: Person, today = todayIso()): boolean => isOverdue(p, today);

/** Open IOUs due within `days`, soonest first, for Home's Upcoming list. */
export function upcoming(people: readonly Person[], today = todayIso(), days = 14): Person[] {
  const end = new Date(today + 'T00:00:00');
  end.setDate(end.getDate() + days);
  const limit = todayIso(end);
  return people.filter((p) => p.dueOn && outstanding(p).minor > 0 && p.dueOn <= limit).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!));
}
