import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { money } from '../money/money';
import { budgetStatus, categoryBreakdown, dayLevel, earningsAndSavings, typicalDay } from './insights';

const nov = [
  anEntry({ kind: 'income', amount: 1_800_000, categoryId: 'salary', occurredAt: '2026-11-26T09:00' }),
  anEntry({ amount: -14_230, categoryId: 'groceries', occurredAt: '2026-11-27T13:42' }),
  anEntry({ amount: -9_500, categoryId: 'fuel', occurredAt: '2026-11-27T14:05' }),
  anEntry({ amount: -3_800, categoryId: 'transport', occurredAt: '2026-11-25T09:10' }),
  anEntry({ kind: 'transfer', amount: -200_000, occurredAt: '2026-11-26T10:00' }),
  anEntry({ kind: 'investment', amount: -100_000, categoryId: 'sip', occurredAt: '2026-11-05T10:00' }),
  anEntry({ kind: 'opening', amount: 1_248_000, occurredAt: '2026-11-01T00:00' }),
  anEntry({ amount: -5_000, categoryId: 'dining', occurredAt: '2026-10-30T20:00' }),
];

describe('earningsAndSavings', () => {
  it('counts only real income and spending in the month (transfers, investments and openings excluded)', () => {
    const r = earningsAndSavings(nov, 'AED', { from: '2026-11-01', to: '2026-11-30' });
    expect(r.earned).toEqual(money(1_800_000, 'AED'));
    expect(r.spent).toEqual(money(27_530, 'AED'));
    expect(r.saved).toEqual(money(1_772_470, 'AED'));
    expect(r.invested).toEqual(money(100_000, 'AED'));
    expect(r.savingsRatePct).toBe(98);
  });

  it('reports a 0% rate and a negative saving when spending exceeds earning', () => {
    const r = earningsAndSavings([anEntry({ amount: -5_000, occurredAt: '2026-11-02T10:00' })], 'AED', { from: '2026-11-01', to: '2026-11-30' });
    expect(r.saved).toEqual(money(-5_000, 'AED'));
    expect(r.savingsRatePct).toBe(0);
  });
});

describe('categoryBreakdown', () => {
  it('ranks categories by spend with whole-number shares that add to 100', () => {
    const r = categoryBreakdown(nov, 'AED', { from: '2026-11-01', to: '2026-11-30' });
    expect(r.map((c) => c.categoryId)).toEqual(['groceries', 'fuel', 'transport']);
    expect(r.map((c) => c.sharePct)).toEqual([52, 34, 14]);
    expect(r.reduce((a, c) => a + c.sharePct, 0)).toBe(100);
  });
});

describe('typicalDay and dayLevel (calendar colours)', () => {
  it('uses the median of spending days, so one huge day does not skew it', () => {
    expect(typicalDay([money(1000, 'AED'), money(2000, 'AED'), money(75_243, 'AED')])).toEqual(money(2000, 'AED'));
    expect(typicalDay([money(1000, 'AED'), money(3000, 'AED')])).toEqual(money(2000, 'AED'));
  });

  it('is zero when nothing was spent', () => {
    expect(typicalDay([])).toBeNull();
  });

  it.each([
    [0, 'zero'],
    [5_000, 'low'],
    [6_000, 'mid'],
    [15_999, 'mid'],
    [16_000, 'high'],
  ] as const)('a day of %i minor against a typical 10,000 is %s', (spend, level) => {
    expect(dayLevel(money(spend, 'AED'), money(10_000, 'AED'))).toBe(level);
  });
});

describe('budgetStatus', () => {
  it.each([
    [79_00, 100_00, 'ok', 79],
    [80_00, 100_00, 'warn', 80],
    [99_99, 100_00, 'warn', 99],
    [100_00, 100_00, 'over', 100],
    [707_40, 600_00, 'over', 117],
  ] as const)('spent %i of %i is %s (%i%%, rounded down so 100%% only shows once over)', (spent, limit, status, pct) => {
    expect(budgetStatus(money(spent, 'AED'), money(limit, 'AED'))).toMatchObject({ status, pct });
  });

  it('reports what is left or how much it is over', () => {
    expect(budgetStatus(money(70_740, 'AED'), money(60_000, 'AED')).remaining).toEqual(money(-10_740, 'AED'));
  });
});
