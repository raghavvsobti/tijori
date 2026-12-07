import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { addDays, amountFor, dayTotals, entriesOn, firstDay, heatLevel, median, monthGrid, monthsBack, monthSummary, mostExpensiveDay, noSpendDays, typicalDay, withDayNote } from './spend-calendar';

const e = (id: string, kind: Entry['kind'], minor: number, at: string, currency: 'AED' | 'INR' = 'INR'): Entry => ({ id, accountId: 'a', kind, money: { minor, currency }, occurredAt: at, source: 'manual' }) as Entry;

const all = [
  e('o', 'opening', 500000, '2026-11-28T08:00'),
  e('1', 'expense', -10000, '2026-12-01T10:00'),
  e('2', 'expense', -5000, '2026-12-01T18:00'),
  e('3', 'income', 900000, '2026-12-01T09:00'),
  e('4', 'expense', -40000, '2026-12-03T12:00'),
  e('5', 'transfer', -20000, '2026-12-04T12:00'),
  e('6', 'expense', -2000, '2026-12-05T12:00'),
  e('7', 'adjustment', -999, '2026-12-05T13:00'),
  e('8', 'expense', -7000, '2026-12-05T12:00', 'AED'),
  e('9', 'refund', 1000, '2026-12-06T12:00'),
  e('10', 'expense', -3000, '2026-11-15T12:00'),
];

describe('spend calendar', () => {
  const t = dayTotals(all, 'INR');

  it('sums spending and income per day, in one currency, skipping openings and balance updates', () => {
    expect(t.get('2026-12-01')).toEqual({ out: 15000, in: 900000, count: 3 });
    expect(t.get('2026-12-04')).toEqual({ out: 0, in: 0, count: 1 });
    expect(t.get('2026-12-05')).toEqual({ out: 2000, in: 0, count: 1 });
    expect(t.has('2026-11-28')).toBe(false);
    expect(dayTotals(all, 'AED').get('2026-12-05')).toEqual({ out: 7000, in: 0, count: 1 });
    expect(amountFor(t.get('2026-12-01'), 'both')).toBe(915000);
    expect(amountFor(t.get('2026-12-01'), 'in')).toBe(900000);
    expect(amountFor(undefined, 'out')).toBe(0);
  });

  it('takes the median of non-zero days', () => {
    expect(median([])).toBe(0);
    expect(median([0, 0])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 0, 2, 3])).toBe(3);
    expect(median([1, 2])).toBe(2);
  });

  it('finds the typical spending day over a trailing window', () => {
    // spending days: 11-15 3000, 12-01 15000, 12-03 40000, 12-05 2000; 12-04 transfer only counts zero
    expect(typicalDay(t, 'out', '2026-12-07')).toBe(9000);
    expect(typicalDay(t, 'out', '2026-12-07', 7)).toBe(15000);
    expect(typicalDay(t, 'out', '2026-10-01')).toBe(0);
  });

  it('grades heat against the typical day', () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(40, 100)).toBe(1);
    expect(heatLevel(50, 100)).toBe(2);
    expect(heatLevel(100, 100)).toBe(2);
    expect(heatLevel(200, 100)).toBe(3);
    expect(heatLevel(201, 100)).toBe(4);
    expect(heatLevel(5, 0)).toBe(2);
  });

  it('counts no-spend days only once they are over, and not before the first entry', () => {
    // Dec 1-6 are past on the 7th; spending on 1, 3, 5 leaves 2, 4, 6
    expect(noSpendDays(t, '2026-12', '2026-12-07')).toBe(3);
    expect(noSpendDays(t, '2026-12', '2026-12-01')).toBe(0);
    expect(noSpendDays(t, '2026-11', '2026-12-07', '2026-11-15')).toBe(15);
    expect(noSpendDays(t, '2026-11', '2026-12-07')).toBe(29);
    expect(noSpendDays(t, '2027-01', '2026-12-07')).toBe(0);
  });

  it('picks the most expensive day, earliest on a tie', () => {
    expect(mostExpensiveDay(t, '2026-12')).toEqual({ day: '2026-12-03', minor: 40000 });
    expect(mostExpensiveDay(t, '2026-12', 'in')).toEqual({ day: '2026-12-01', minor: 900000 });
    expect(mostExpensiveDay(t, '2026-10')).toBeNull();
    const tie = dayTotals([e('a', 'expense', -5, '2026-12-09T10:00'), e('b', 'expense', -5, '2026-12-02T10:00')], 'INR');
    expect(mostExpensiveDay(tie, '2026-12')?.day).toBe('2026-12-02');
  });

  it('totals a month and averages over the days gone by', () => {
    expect(monthSummary(t, '2026-12', 'out', '2026-12-07')).toEqual({ total: 57000, perDay: 8143, days: 7 });
    expect(monthSummary(t, '2026-11', 'out', '2026-12-07')).toEqual({ total: 3000, perDay: 100, days: 30 });
    expect(monthSummary(t, '2027-01', 'out', '2026-12-07')).toEqual({ total: 0, perDay: 0, days: 0 });
  });

  it('lays a month out in Monday-first weeks', () => {
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g.length % 7).toBe(0);
    expect(g[0]).toBeNull();
    expect(g[1]).toBe('2026-12-01');
    expect(g.filter(Boolean)).toHaveLength(31);
    expect(monthGrid('2026-06')[0]).toBe('2026-06-01'); // a Monday
    expect(monthGrid('2026-02')).toHaveLength(35);
  });

  it('steps days and months across boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(monthsBack('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
  });

  it('lists a day, finds the first day and keeps notes', () => {
    expect(entriesOn(all, '2026-12-01', 'INR').map((x) => x.id)).toEqual(['2', '1', '3']);
    expect(entriesOn(all, '2026-12-05', 'INR').map((x) => x.id)).toEqual(['6']);
    expect(firstDay(all, 'INR')).toBe('2026-11-15');
    expect(firstDay(all, 'USD')).toBeUndefined();
    expect(withDayNote({}, '2026-12-01', '  Diwali gifts ')).toEqual({ '2026-12-01': 'Diwali gifts' });
    expect(withDayNote({ '2026-12-01': 'x' }, '2026-12-01', ' ')).toEqual({});
  });
});

import { incomeKind, incomeKindsByDay } from './spend-calendar';
describe('income kinds', () => {
  const inc = (id: string, at: string, extra: Record<string, unknown> = {}) => ({ id, accountId: 'a', kind: 'income', money: { minor: 100000, currency: 'INR' }, occurredAt: at, source: 'sms', ...extra }) as never;
  it('tells salary, cash deposit and other credits apart', () => {
    expect(incomeKind(inc('1', '2026-12-01T09:00', { categoryId: 'salary' }))).toBe('salary');
    expect(incomeKind(inc('2', '2026-12-01T09:00', { merchant: 'Salary' }))).toBe('salary');
    expect(incomeKind(inc('3', '2026-12-01T09:00', { merchant: 'CASH DEPOSIT CDM' }))).toBe('cash');
    expect(incomeKind(inc('4', '2026-12-01T09:00', { merchant: 'Rahul Sharma' }))).toBe('other');
  });
  it('keeps the strongest kind per day and skips non-income', () => {
    const list = [
      inc('1', '2026-12-01T09:00', { merchant: 'Rahul' }),
      inc('2', '2026-12-01T10:00', { categoryId: 'salary' }),
      inc('3', '2026-12-02T10:00', { merchant: 'Rahul' }),
      inc('4', '2026-12-03T10:00', { kind: 'transfer' }),
      inc('5', '2026-12-04T10:00', { kind: 'refund' }),
    ];
    expect([...incomeKindsByDay(list, 'INR')]).toEqual([
      ['2026-12-01', 'salary'],
      ['2026-12-02', 'other'],
    ]);
    expect(incomeKindsByDay(list, 'AED').size).toBe(0);
  });
});
