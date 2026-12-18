import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { budgetIdeas, budgetPace, changeLabel, monthCompare, roundUpNice, spentInRows } from './trends';

const e = (day: string, minor: number, categoryId: string | null = 'groceries', kind = 'expense', currency = 'AED'): Entry =>
  ({ id: `${day}${minor}${categoryId}`, kind, categoryId: categoryId ?? undefined, money: { minor: -minor, currency }, occurredAt: `${day}T10:00:00`, accountId: 'a' }) as unknown as Entry;

describe('monthCompare', () => {
  it('sets this month against the same days of last month', () => {
    const [g] = monthCompare([e('2026-12-03', 5000), e('2026-12-11', 2000, 'fuel'), e('2026-11-05', 4000), e('2026-11-25', 9000), e('2026-12-20', 700), e('2026-10-01', 100), e('2026-12-02', 800, 'x', 'transfer')], '2026-12-11');
    expect(g).toMatchObject({ currency: 'AED', nowMinor: 7000, beforeMinor: 4000 });
    expect(g!.rows).toEqual([
      { categoryId: 'groceries', nowMinor: 5000, beforeMinor: 4000 },
      { categoryId: 'fuel', nowMinor: 2000, beforeMinor: 0 },
    ]);
  });
  it('steps back over a new year and keeps currencies apart', () => {
    const groups = monthCompare([e('2027-01-02', 100), e('2026-12-01', 300), e('2027-01-02', 900, 'fuel', 'expense', 'INR'), e('2027-01-01', 50, null)], '2027-01-05');
    expect(groups.map((g) => g.currency)).toEqual(['INR', 'AED']);
    expect(groups[1]).toMatchObject({ nowMinor: 150, beforeMinor: 300 });
    expect(groups[1]!.rows.map((r) => r.categoryId)).toContain('uncategorized');
  });
});

describe('changeLabel', () => {
  it('reads as a percent', () => {
    expect(changeLabel(118, 100)).toBe('+18%');
    expect(changeLabel(60, 100)).toBe('-40%');
    expect(changeLabel(100, 100)).toBe('Same');
    expect(changeLabel(5, 0)).toBe('New');
    expect(changeLabel(0, 0)).toBe('');
  });
});

describe('roundUpNice', () => {
  it('rounds up in easy steps', () => {
    expect(roundUpNice(4210)).toBe(5000);
    expect(roundUpNice(44880)).toBe(45000);
    expect(roundUpNice(123400)).toBe(130000);
    expect(roundUpNice(730000)).toBe(750000);
    expect(roundUpNice(10000)).toBe(10000);
  });
});

describe('budgetIdeas', () => {
  it('averages the full months on record and skips what has a budget', () => {
    const ideas = budgetIdeas(
      [e('2026-11-05', 40000), e('2026-10-05', 20000), e('2026-11-09', 9000, 'fuel'), e('2026-11-10', 5000, 'dining'), e('2026-12-01', 99999, 'shopping'), e('2026-11-02', 700, null)],
      [{ categoryId: 'dining', currency: 'AED', limitMinor: 100 }],
      'AED',
      '2026-12-11',
    );
    expect(ideas).toEqual([
      { categoryId: 'groceries', usualMinor: 30000, limitMinor: 30000 },
      { categoryId: 'fuel', usualMinor: 4500, limitMinor: 5000 },
    ]);
  });
  it('uses the last 30 days when no full month is on record', () => {
    expect(budgetIdeas([e('2026-12-03', 12300), e('2026-12-03', 1, 'fuel', 'expense', 'INR')], [], 'AED', '2026-12-11')).toEqual([{ categoryId: 'groceries', usualMinor: 12300, limitMinor: 15000 }]);
    expect(budgetIdeas([], [], 'AED', '2026-12-11')).toEqual([]);
  });
});

describe('spentInRows', () => {
  it('sums one currency and gives up on a mix', () => {
    expect(spentInRows([e('2026-12-03', 100), e('2026-12-03', 250), e('2026-12-03', 900, 'x', 'transfer')])).toEqual([{ minor: 350, currency: 'AED' }]);
    expect(spentInRows([e('2026-12-03', 100), e('2026-12-03', 250, 'x', 'expense', 'INR')])).toEqual([
      { minor: 100, currency: 'AED' },
      { minor: 250, currency: 'INR' },
    ]);
    expect(spentInRows([])).toEqual([]);
  });
});

describe('budgetPace', () => {
  it('names the day a budget runs out at this pace', () => {
    expect(budgetPace(30000, 60000, 10, 31)).toEqual({ endMinor: 93000, crossDay: 20 });
    expect(budgetPace(59000, 60000, 10, 31).crossDay).toBe(11);
  });
  it('is quiet when the month ends inside the limit, or it is already over', () => {
    expect(budgetPace(10000, 60000, 10, 31)).toEqual({ endMinor: 31000, crossDay: null });
    expect(budgetPace(70000, 60000, 10, 31).crossDay).toBeNull();
    expect(budgetPace(0, 60000, 10, 31)).toEqual({ endMinor: 0, crossDay: null });
  });
});
