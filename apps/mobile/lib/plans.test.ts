import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { unbudgetedRows, budgetRows, budgetTotal, daysLeftInMonth, openTotals, parseStatement, personOverdue, upcoming } from './plans';
import type { Person } from './persisted';

const now = new Date(2026, 10, 27, 12, 0);
const spend = (id: string, minor: number, categoryId: string, at = '2026-11-10T10:00') => anEntry({ id, kind: 'expense', money: { minor: -minor, currency: 'AED' }, categoryId, occurredAt: at });

describe('budgets', () => {
  it('sums this month per category and flags warn and over', () => {
    const entries = [spend('a', 50_000, 'dining'), spend('b', 20_000, 'dining'), spend('c', 99_999, 'dining', '2026-10-30T10:00'), spend('d', 8_500, 'fuel')];
    const rows = budgetRows(
      [
        { categoryId: 'dining', currency: 'AED', limitMinor: 60_000 },
        { categoryId: 'fuel', currency: 'AED', limitMinor: 10_000 },
        { categoryId: 'bills', currency: 'USD', limitMinor: 10_000 },
      ],
      entries,
      'AED',
      now,
    );
    expect(rows.map((r) => [r.categoryId, r.spent, r.status])).toEqual([
      ['dining', 70_000, 'over'],
      ['fuel', 8_500, 'warn'],
    ]);
    expect(budgetTotal(rows)).toEqual({ spent: 78_500, limit: 70_000, pct: 112 });
    expect(budgetTotal([])).toEqual({ spent: 0, limit: 0, pct: 0 });
    expect(daysLeftInMonth(now)).toBe(3);
  });
});

describe('parseStatement', () => {
  it('reads ISO and day-first dates, negative and Dr spends, and quoted commas', () => {
    const { lines, skipped } = parseStatement('2026-10-14,Annual card fee,-300.00\n22/10/2026;Spinneys;68.00 Dr\n2026-10-25,"Salary, Oct",18000\nnot a row', 'AED');
    expect(lines.map((l) => [l.date, l.description, l.amount.minor])).toEqual([
      ['2026-10-14', 'Annual card fee', -30_000],
      ['2026-10-22', 'Spinneys', -6_800],
      ['2026-10-25', 'Salary, Oct', 1_800_000],
    ]);
    expect(skipped).toEqual(['not a row']);
  });

  it('skips a row with a bad date or amount', () => {
    expect(parseStatement('yesterday,Shop,12\n2026-10-01,Shop,abc', 'AED').skipped).toHaveLength(2);
  });
});

describe('give and take', () => {
  const people: Person[] = [
    { id: '1', name: 'Ahmed', direction: 'give', money: { minor: 120_000, currency: 'AED' }, payments: [], dueOn: '2026-11-30' },
    { id: '2', name: 'Rahul', direction: 'take', money: { minor: 120_000, currency: 'AED' }, payments: [{ minor: 35_000, currency: 'AED' }], dueOn: '2026-11-15' },
    { id: '3', name: 'Mom', direction: 'give', money: { minor: 2_500_000, currency: 'INR' }, payments: [] },
    { id: '4', name: 'Settled', direction: 'give', money: { minor: 100, currency: 'AED' }, payments: [{ minor: 100, currency: 'AED' }], dueOn: '2026-11-28' },
  ];

  it('totals what is still open per side and currency', () => {
    expect(openTotals(people)).toEqual({ give: { AED: 120_000, INR: 2_500_000 }, take: { AED: 85_000 } });
  });

  it('lists open items due soon, soonest first, and spots overdue ones', () => {
    expect(upcoming(people, '2026-11-27').map((p) => p.name)).toEqual(['Rahul', 'Ahmed']);
    expect(personOverdue(people[1]!, '2026-11-27')).toBe(true);
    expect(personOverdue(people[0]!, '2026-11-27')).toBe(false);
  });
});

describe('unbudgetedRows', () => {
  const e = (id: string, categoryId: string | undefined, minor: number, at = '2026-12-10T10:00', currency: 'AED' | 'INR' = 'AED', kind: 'expense' | 'income' = 'expense') =>
    ({ id, accountId: 'a', kind, money: { minor, currency }, occurredAt: at, source: 'manual', ...(categoryId ? { categoryId } : {}) }) as never;
  it('lists this month spending with no budget, biggest first, a brand new category included', () => {
    const rows = unbudgetedRows(
      [{ categoryId: 'fuel', currency: 'AED', limitMinor: 30000 }],
      [
        e('1', 'fuel', -5000),
        e('2', 'car-wash', -4000),
        e('3', 'dining', -9000),
        e('4', 'car-wash', -1000),
        e('5', undefined, -200),
        e('6', 'dining', -700, '2026-11-30T10:00'),
        e('7', 'dining', -100, '2026-12-01T10:00', 'INR'),
        e('8', 'salary', 900000, '2026-12-01T10:00', 'AED', 'income'),
      ],
      'AED',
      new Date(2026, 11, 14),
    );
    expect(rows).toEqual([
      { categoryId: 'dining', spent: 9000 },
      { categoryId: 'car-wash', spent: 5000 },
      { categoryId: 'uncategorized', spent: 200 },
    ]);
  });
  it('a budget of zero does not cover its category', () => {
    expect(unbudgetedRows([{ categoryId: 'dining', currency: 'AED', limitMinor: 0 }], [e('1', 'dining', -900)], 'AED', new Date(2026, 11, 14))).toEqual([{ categoryId: 'dining', spent: 900 }]);
  });
});
