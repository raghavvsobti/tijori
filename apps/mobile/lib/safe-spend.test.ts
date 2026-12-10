import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { billsDueThisMonth, runway, safeToSpend } from './safe-spend';
import type { Bill } from './bills';

const spend = (id: string, minor: number, at: string): Entry => ({ id, accountId: 'a', kind: 'expense', money: { minor: -minor, currency: 'AED' }, occurredAt: at, source: 'sms' });

describe('safe to spend', () => {
  it('shares what is left over the days left, today included, less what went today', () => {
    // 10 Dec: 22 days left. 7,660 budget, 4,385.81 spent of which 50.00 today, no bills.
    const s = safeToSpend(766000, 438581, 5000, 0, '2026-12-10');
    expect(s.days).toBe(22);
    expect(s.perDayMinor).toBe(Math.floor((766000 - (438581 - 5000)) / 22));
    expect(s.todayMinor).toBe(s.perDayMinor - 5000);
  });
  it('holds unpaid bills back and never goes below zero', () => {
    expect(safeToSpend(100000, 90000, 0, 20000, '2026-12-30')).toMatchObject({ todayMinor: 0, over: true });
  });
  it('adds up unpaid bills due by the month end', () => {
    const bill: Bill = { id: 'b', name: 'DEWA', currency: 'AED', amountMinor: 30000, varies: false, dueOn: '2026-11-20', repeat: 'monthly', remindDays: 0, payments: [] };
    expect(billsDueThisMonth([bill], 'AED', '2026-12-10')).toBe(30000);
    expect(billsDueThisMonth([bill], 'AED', '2026-12-21')).toBe(0);
    expect(billsDueThisMonth([{ ...bill, payments: [{ due: '2026-12-20', on: '2026-12-09', amountMinor: 30000 }] }], 'AED', '2026-12-10')).toBe(0);
  });
  it('says when the balance runs out at the last 30 days’ pace', () => {
    const entries = [spend('1', 300000, '2026-12-01T10:00'), spend('2', 300000, '2026-11-20T10:00')];
    expect(runway(1000000, entries, 'AED', '2026-12-10')).toEqual({ until: '2027-01-29', days: 50, perDayMinor: 20000 });
    expect(runway(1000000, [], 'AED', '2026-12-10')).toBeNull();
  });
});
