import { isEarning, isSpending, type CurrencyCode, type Entry } from '@tijori/core';

export type FlowKind = 'expense' | 'income';
export type FlowRange = 'month' | 'year' | 'all';

export interface FlowFilter {
  kind: FlowKind;
  currency: CurrencyCode;
  range: FlowRange;
  /** YYYY-MM for a month, YYYY for a year; ignored for all. */
  anchor: string;
  /** null for every category. */
  categoryId: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const daysIn = (ym: string): number => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();

/** Moves a month (YYYY-MM) or year (YYYY) anchor back or forward. */
export function shiftAnchor(range: FlowRange, anchor: string, by: number): string {
  if (range === 'year') return String(Number(anchor) + by);
  if (range === 'month') {
    const d = new Date(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1 + by, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  return anchor;
}

export function anchorLabel(range: FlowRange, anchor: string): string {
  if (range === 'month') return `${MONTHS[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}`;
  if (range === 'year') return anchor;
  return 'All time';
}

/** Income or spending entries that match the filter, newest first. Amounts stay signed as stored. */
export function flows(entries: readonly Entry[], f: FlowFilter): Entry[] {
  const want = f.kind === 'expense' ? isSpending : isEarning;
  return entries
    .filter((e) => want(e) && e.money.currency === f.currency)
    .filter((e) => f.range === 'all' || e.occurredAt.startsWith(f.anchor))
    .filter((e) => f.categoryId === null || e.categoryId === f.categoryId)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export const totalOf = (list: readonly Entry[]): number => list.reduce((s, e) => s + Math.abs(e.money.minor), 0);

/** Bars for the chart: days of the month, months of the year, or each year for all time. */
export function flowSeries(list: readonly Entry[], range: FlowRange, anchor: string): { label: string; minor: number }[] {
  if (range === 'month') {
    const out = Array.from({ length: daysIn(anchor) }, (_, i) => ({ label: String(i + 1), minor: 0 }));
    for (const e of list) out[Number(e.occurredAt.slice(8, 10)) - 1]!.minor += Math.abs(e.money.minor);
    return out;
  }
  if (range === 'year') {
    const out = MONTHS.map((m) => ({ label: m, minor: 0 }));
    for (const e of list) out[Number(e.occurredAt.slice(5, 7)) - 1]!.minor += Math.abs(e.money.minor);
    return out;
  }
  const years = new Map<string, number>();
  for (const e of list) years.set(e.occurredAt.slice(0, 4), (years.get(e.occurredAt.slice(0, 4)) ?? 0) + Math.abs(e.money.minor));
  if (!years.size) return [];
  const ys = [...years.keys()].map(Number);
  const out: { label: string; minor: number }[] = [];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) out.push({ label: String(y), minor: years.get(String(y)) ?? 0 });
  return out;
}

/** Total per category, biggest first. Entries without one count as "uncategorized". */
export function flowByCategory(list: readonly Entry[]): { categoryId: string; minor: number }[] {
  const m = new Map<string, number>();
  for (const e of list) m.set(e.categoryId ?? 'uncategorized', (m.get(e.categoryId ?? 'uncategorized') ?? 0) + Math.abs(e.money.minor));
  return [...m.entries()].map(([categoryId, minor]) => ({ categoryId, minor })).sort((a, b) => b.minor - a.minor);
}
