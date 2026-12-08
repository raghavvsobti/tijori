import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { DEFAULT_CATEGORIES } from '@tijori/core';
import { dayLabel, entryMeta, groupByDay, longDate, spentThisMonth, whenLabel } from './present';

const now = new Date(2026, 10, 27, 15, 0);

describe('present', () => {
  it('labels days the way the design does', () => {
    expect(dayLabel('2026-11-27T13:42', now)).toBe('Today');
    expect(dayLabel('2026-11-26T09:00', now)).toBe('Yesterday');
    expect(dayLabel('2026-11-24T09:00', now)).toBe('Tue 24 November');
    expect(whenLabel('2026-11-27T13:42', now)).toBe('Today, 13:42');
    expect(longDate(now)).toBe('Friday, 27 November');
  });

  it('builds row meta from category and source', () => {
    expect(entryMeta(anEntry({ categoryId: 'groceries', source: 'sms' }), DEFAULT_CATEGORIES)).toBe('Groceries · SMS');
    expect(
      entryMeta(
        (() => {
          const { categoryId: _c, ...e } = anEntry({ kind: 'transfer', source: 'manual' });
          return e;
        })(),
        DEFAULT_CATEGORIES,
      ),
    ).toBe('Transfer · Manual');
  });

  it('groups consecutive entries by day', () => {
    const g = groupByDay([{ occurredAt: '2026-11-27T10:00' }, { occurredAt: '2026-11-27T09:00' }, { occurredAt: '2026-11-26T09:00' }], now);
    expect(g.map((x) => [x.day, x.rows.length])).toEqual([
      ['Today', 2],
      ['Yesterday', 1],
    ]);
  });

  it("sums only this month's expenses per currency", () => {
    const s = spentThisMonth(
      [
        anEntry({ id: 'a', kind: 'expense', money: { minor: -100, currency: 'AED' }, occurredAt: '2026-11-02T10:00' }),
        anEntry({ id: 'b', kind: 'expense', money: { minor: -50, currency: 'AED' }, occurredAt: '2026-10-30T10:00' }),
        anEntry({ id: 'c', kind: 'income', money: { minor: 500, currency: 'AED' }, occurredAt: '2026-11-02T10:00' }),
      ],
      now,
    );
    expect(s).toEqual({ AED: 100 });
  });
});
