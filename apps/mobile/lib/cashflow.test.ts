import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { anchorLabel, flowByCategory, flowSeries, flows, shiftAnchor, totalOf, type FlowFilter } from './cashflow';

const e = (id: string, kind: Entry['kind'], minor: number, at: string, categoryId?: string, currency: 'AED' | 'INR' = 'AED'): Entry =>
  ({ id, accountId: 'a', kind, money: { minor, currency }, occurredAt: at, source: 'manual', ...(categoryId ? { categoryId } : {}) }) as Entry;
const all = [
  e('1', 'expense', -5000, '2026-12-01T10:00', 'fuel'),
  e('2', 'expense', -2000, '2026-12-03T10:00', 'dining'),
  e('3', 'expense', -1000, '2026-11-20T10:00', 'fuel'),
  e('4', 'income', 900000, '2026-12-01T09:00', 'salary'),
  e('5', 'transfer', -3000, '2026-12-02T10:00'),
  e('6', 'expense', -700, '2025-05-02T10:00', 'fuel'),
  e('7', 'expense', -100, '2026-12-04T10:00', 'fuel', 'INR'),
];
const f = (x: Partial<FlowFilter>): FlowFilter => ({ kind: 'expense', currency: 'AED', range: 'month', anchor: '2026-12', categoryId: null, ...x });

describe('cashflow', () => {
  it('filters by kind, currency, month and category', () => {
    expect(flows(all, f({})).map((x) => x.id)).toEqual(['2', '1']);
    expect(flows(all, f({ categoryId: 'fuel' })).map((x) => x.id)).toEqual(['1']);
    expect(flows(all, f({ kind: 'income' })).map((x) => x.id)).toEqual(['4']);
    expect(flows(all, f({ range: 'year', anchor: '2026' })).map((x) => x.id)).toEqual(['2', '1', '3']);
    expect(totalOf(flows(all, f({ range: 'all' })))).toBe(8700);
  });
  it('builds day, month and year bars', () => {
    const days = flowSeries(flows(all, f({})), 'month', '2026-12');
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ label: '1', minor: 5000 });
    expect(days[2]!.minor).toBe(2000);
    const months = flowSeries(flows(all, f({ range: 'year', anchor: '2026' })), 'year', '2026');
    expect(months[10]).toEqual({ label: 'Nov', minor: 1000 });
    expect(flowSeries(flows(all, f({ range: 'all' })), 'all', '')).toEqual([
      { label: '2025', minor: 700 },
      { label: '2026', minor: 8000 },
    ]);
    expect(flowSeries([], 'all', '')).toEqual([]);
  });
  it('totals by category and moves anchors', () => {
    expect(flowByCategory(flows(all, f({ range: 'all' })))).toEqual([
      { categoryId: 'fuel', minor: 6700 },
      { categoryId: 'dining', minor: 2000 },
    ]);
    expect(shiftAnchor('month', '2026-01', -1)).toBe('2025-12');
    expect(shiftAnchor('month', '2026-12', 1)).toBe('2027-01');
    expect(shiftAnchor('year', '2026', 1)).toBe('2027');
    expect(anchorLabel('month', '2026-02')).toBe('Feb 2026');
  });
});
