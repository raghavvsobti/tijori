import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { afford, monthlyIncome, workTime } from './afford';

const TODAY = '2026-12-14';
const e = (id: string, day: string, minor: number, kind: Entry['kind'] = 'expense'): Entry => ({ id, accountId: 'a', kind, money: { minor, currency: 'INR' }, occurredAt: `${day}T10:00`, source: 'manual' });
// 3,000 a day for 30 days = 90,000 a month. Salary 176,000 a month for three months = 1,000 an hour.
const spends = Array.from({ length: 30 }, (_, i) => e(`s${i}`, new Date(Date.UTC(2026, 11, 14 - i)).toISOString().slice(0, 10), -300000));
const pay = [e('p1', '2026-12-01', 17600000, 'income'), e('p2', '2026-11-01', 17600000, 'income'), e('p3', '2026-10-01', 17600000, 'income')];
const base = { currency: 'INR' as const, entries: [...spends, ...pay], today: TODAY, billsMinor: 0, daysLeft: 18 };

describe('afford', () => {
  it('says yes when it fits balance and budget, with the cost in work and days', () => {
    const a = afford({ ...base, priceMinor: 500000, balanceMinor: 50000000, budget: { limitMinor: 10000000, spentMinor: 4000000 } });
    expect(a).toMatchObject({ verdict: 'yes', headline: 'Yes, comfortably', balanceAfterMinor: 49500000, budgetAfterMinor: 5500000, perDayAfterMinor: 305555, daysOfSpending: 1.7, workHours: 5, runwayLostDays: 1 });
  });
  it('says no when it costs more than the balance, or leaves bills uncovered', () => {
    expect(afford({ ...base, priceMinor: 600, balanceMinor: 500 })).toMatchObject({ verdict: 'no', headline: 'Not yet' });
    expect(afford({ ...base, priceMinor: 400, balanceMinor: 500, billsMinor: 200 })).toMatchObject({ verdict: 'no', headline: 'Not this month' });
  });
  it('warns when the money is there but the budget is not', () => {
    const a = afford({ ...base, priceMinor: 7000000, balanceMinor: 50000000, budget: { limitMinor: 10000000, spentMinor: 4000000 } });
    expect(a).toMatchObject({ verdict: 'tight', headline: 'You have the money, not the budget', budgetAfterMinor: -1000000, perDayAfterMinor: 0 });
  });
  it('warns when under a month of normal spending would be left', () => {
    expect(afford({ ...base, priceMinor: 5000000, balanceMinor: 12000000 })).toMatchObject({ verdict: 'tight', headline: 'Yes, but it leaves you thin', budgetAfterMinor: null, perDayAfterMinor: null });
  });
  it('with no budget and no history, answers from the balance alone', () => {
    const a = afford({ ...base, entries: [], priceMinor: 100, balanceMinor: 1000 });
    expect(a).toMatchObject({ verdict: 'yes', daysOfSpending: null, workHours: null, runwayLostDays: null });
    expect(a.why).toMatch(/Set a budget/);
  });
  it('averages income over 90 days', () => {
    expect(monthlyIncome([...pay, e('old', '2026-08-01', 99999999, 'income')], 'INR', TODAY)).toBe(17600000);
  });
  it('writes work time in words', () => {
    expect(workTime(0.5)).toBe('30 minutes');
    expect(workTime(0.001)).toBe('1 minutes');
    expect(workTime(1)).toBe('1 hour');
    expect(workTime(3.5)).toBe('3.5 hours');
    expect(workTime(8)).toBe('1 working day');
    expect(workTime(20)).toBe('2.5 working days');
    expect(workTime(264)).toBe('1.5 working months');
    expect(workTime(176)).toBe('1 working month');
  });
});
