import { isEarning, isSpending, type CurrencyCode, type Entry } from '@tijori/core';

/** Which money the calendar colours by: spending, income, or both added together. */
export type CalendarScope = 'out' | 'in' | 'both';

export interface DayTotal {
  /** Spending that day, positive minor units. */
  out: number;
  /** Income that day, positive minor units. */
  in: number;
  /** Entries that day (spending, income, refunds, transfers), not counting opening balances or balance updates. */
  count: number;
}

/** Day notes the user writes in the calendar, by YYYY-MM-DD. */
export const DAY_NOTES_KEY = 'dayNotes';
export type DayNotes = Record<string, string>;

const two = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateOf = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

export const daysInMonth = (ym: string): number => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();

/** YYYY-MM-DD shifted by whole days. */
export function addDays(iso: string, by: number): string {
  const d = dateOf(iso);
  d.setDate(d.getDate() + by);
  return isoOf(d);
}

/** Entries that belong on a day's list: real money movements, not opening balances or balance updates. */
export const movesMoney = (e: Entry): boolean => e.kind !== 'opening' && e.kind !== 'adjustment';

/** Per-day totals in one currency, keyed YYYY-MM-DD. Days with nothing are left out. */
export function dayTotals(entries: readonly Entry[], currency: CurrencyCode): Map<string, DayTotal> {
  const out = new Map<string, DayTotal>();
  for (const e of entries) {
    if (e.money.currency !== currency || !movesMoney(e)) continue;
    const day = e.occurredAt.slice(0, 10);
    const t = out.get(day) ?? { out: 0, in: 0, count: 0 };
    if (isSpending(e)) t.out += Math.abs(e.money.minor);
    if (isEarning(e)) t.in += e.money.minor;
    t.count += 1;
    out.set(day, t);
  }
  return out;
}

export const amountFor = (t: DayTotal | undefined, scope: CalendarScope): number => (!t ? 0 : scope === 'out' ? t.out : scope === 'in' ? t.in : t.out + t.in);

/** Middle value of the non-zero amounts; 0 when there are none. Even counts average the two middles. */
export function median(values: readonly number[]): number {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return 0;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : Math.round((v[mid - 1]! + v[mid]!) / 2);
}

/** The typical day: median of the days with any money in scope, over the `window` days ending on `end` (inclusive). */
export function typicalDay(totals: ReadonlyMap<string, DayTotal>, scope: CalendarScope, end: string, window = 90): number {
  const start = addDays(end, -(window - 1));
  const vals: number[] = [];
  for (const [day, t] of totals) if (day >= start && day <= end) vals.push(amountFor(t, scope));
  return median(vals);
}

/** Heat from 0 (nothing) to 4 (more than twice the typical day). */
export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export function heatLevel(amount: number, typical: number): HeatLevel {
  if (amount <= 0) return 0;
  if (typical <= 0) return 2;
  const r = amount / typical;
  if (r < 0.5) return 1;
  if (r <= 1) return 2;
  if (r <= 2) return 3;
  return 4;
}

export const HEAT_LABELS: Record<Exclude<HeatLevel, 0>, string> = { 1: 'Under half', 2: 'Up to typical', 3: 'Up to 2x', 4: 'Over 2x' };

/** Days of the month that are over (before today), not before `since`, with no spending. */
export function noSpendDays(totals: ReadonlyMap<string, DayTotal>, ym: string, today: string, since?: string): number {
  let n = 0;
  for (let d = 1; d <= daysInMonth(ym); d++) {
    const day = `${ym}-${two(d)}`;
    if (day >= today) break;
    if (since && day < since) continue;
    if (!(totals.get(day)?.out ?? 0)) n++;
  }
  return n;
}

/** The month's biggest day in scope, earliest on a tie. Null when nothing moved. */
export function mostExpensiveDay(totals: ReadonlyMap<string, DayTotal>, ym: string, scope: CalendarScope = 'out'): { day: string; minor: number } | null {
  let best: { day: string; minor: number } | null = null;
  for (const [day, t] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
    if (!day.startsWith(ym)) continue;
    const minor = amountFor(t, scope);
    if (minor > 0 && (!best || minor > best.minor)) best = { day, minor };
  }
  return best;
}

/** Month total in scope, and the daily average over the days that have passed (all of them for a past month). */
export function monthSummary(totals: ReadonlyMap<string, DayTotal>, ym: string, scope: CalendarScope, today: string): { total: number; perDay: number; days: number } {
  let total = 0;
  for (const [day, t] of totals) if (day.startsWith(ym)) total += amountFor(t, scope);
  const thisMonth = today.slice(0, 7);
  const days = ym < thisMonth ? daysInMonth(ym) : ym === thisMonth ? Number(today.slice(8, 10)) : 0;
  return { total, perDay: days ? Math.round(total / days) : 0, days };
}

/** Calendar cells for a month, weeks starting Monday: null pads the first and last week. */
export function monthGrid(ym: string): (string | null)[] {
  const first = dateOf(`${ym}-01`).getDay();
  const lead = (first + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth(ym); d++) cells.push(`${ym}-${two(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The `count` months ending at `ym`, oldest first, as YYYY-MM. */
export function monthsBack(ym: string, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 - i, 1);
    out.push(`${d.getFullYear()}-${two(d.getMonth() + 1)}`);
  }
  return out;
}

/** The day's entries in one currency, newest first. */
export function entriesOn(entries: readonly Entry[], day: string, currency: CurrencyCode): Entry[] {
  return entries.filter((e) => e.money.currency === currency && movesMoney(e) && e.occurredAt.startsWith(day)).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

/** Earliest day with any entry in the currency, so no-spend days never count time before the user started. */
export function firstDay(entries: readonly Entry[], currency: CurrencyCode): string | undefined {
  let first: string | undefined;
  for (const e of entries) {
    if (e.money.currency !== currency) continue;
    const d = e.occurredAt.slice(0, 10);
    if (!first || d < first) first = d;
  }
  return first;
}

/** Saves or clears a day's note, returning the new map. Blank text removes the note. */
export function withDayNote(notes: DayNotes, day: string, text: string): DayNotes {
  const next = { ...notes };
  if (text.trim()) next[day] = text.trim();
  else delete next[day];
  return next;
}

/** What kind of money came in: pay, cash put in at a machine or counter, or anything else such as a transfer from someone. */
export type IncomeKind = 'salary' | 'cash' | 'other';
export const INCOME_RANK: Record<IncomeKind, number> = { salary: 3, cash: 2, other: 1 };

export function incomeKind(e: Entry): IncomeKind {
  const text = `${e.merchant ?? ''} ${e.note ?? ''}`;
  if (e.categoryId === 'salary' || /salary/i.test(text)) return 'salary';
  if (/cash\s*(deposit|dep\b)|\bcdm\b/i.test(text)) return 'cash';
  return 'other';
}

/** The strongest kind of income on each day (salary, then cash, then other), in one currency. Days with no income are left out. */
export function incomeKindsByDay(entries: readonly Entry[], currency: CurrencyCode): Map<string, IncomeKind> {
  const out = new Map<string, IncomeKind>();
  for (const e of entries) {
    if (e.money.currency !== currency || !movesMoney(e) || !isEarning(e)) continue;
    const day = e.occurredAt.slice(0, 10);
    const k = incomeKind(e);
    const old = out.get(day);
    if (!old || INCOME_RANK[k] > INCOME_RANK[old]) out.set(day, k);
  }
  return out;
}
