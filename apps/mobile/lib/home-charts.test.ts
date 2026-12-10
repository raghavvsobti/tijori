import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { monthByCategory, weekSpend } from './home-charts';

const e = (at: string, minor: number, categoryId?: string, currency = 'AED', kind: Entry['kind'] = 'expense'): Entry =>
  ({ id: at + minor + (categoryId ?? ''), accountId: 'a', kind, money: { minor, currency }, occurredAt: at, source: 'manual', ...(categoryId ? { categoryId } : {}) }) as Entry;

describe('home charts', () => {
  const list = [
    e('2026-12-07T10:00', -1000, 'food'),
    e('2026-12-10T10:00', -500, 'fuel'),
    e('2026-12-10T12:00', -250, 'food'),
    e('2026-12-10T12:00', -999, 'food', 'INR'),
    e('2026-12-10T12:00', 5000, undefined, 'AED', 'income'),
    e('2026-11-30T10:00', -700, 'rent'),
  ];
  it('sums each day of this week', () => {
    const w = weekSpend(list, 'AED', '2026-12-10');
    expect(w.labels).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(w.values).toEqual([1000, 0, 0, 750, 0, 0, 0]);
    expect(w.todayIndex).toBe(3);
    expect(w.names[3]).toBe('Thu 10 Dec · today');
  });
  it('groups the month by category, folding small ones together', () => {
    expect(monthByCategory(list, 'AED', '2026-12-10')).toEqual([
      { categoryId: 'food', minor: 1250 },
      { categoryId: 'fuel', minor: 500 },
    ]);
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((c, i) => e(`2026-12-0${i + 1}T10:00`, -(100 - i), c));
    const r = monthByCategory(many, 'AED', '2026-12-10', 4);
    expect(r).toHaveLength(4);
    expect(r[3]).toEqual({ categoryId: undefined, minor: 97 + 96 + 95, rest: true });
  });
});
