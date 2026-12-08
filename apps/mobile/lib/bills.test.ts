import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { billAmount, billKeywords, billReminders, billState, billTotals, dueDatesBetween, markPaid, matchBill, nextDueDate, prevDueDate, shortDate, unmarkPaid, type Bill } from './bills';

const dewa: Bill = { id: 'b1', name: 'DEWA electricity', currency: 'AED', amountMinor: 45_000, varies: true, dueOn: '2026-10-15', repeat: 'monthly', remindDays: 3, payments: [] };
const rent: Bill = { id: 'b2', name: 'Rent', currency: 'AED', amountMinor: 900_000, varies: false, dueOn: '2026-01-31', repeat: 'monthly', remindDays: 5, keywords: ['emaar'], payments: [] };
const ins: Bill = { id: 'b3', name: 'Car insurance', currency: 'INR', amountMinor: 1_200_000, varies: false, dueOn: '2026-03-10', repeat: 'yearly', remindDays: 7, payments: [] };
const once: Bill = { id: 'b4', name: 'Visa renewal', currency: 'AED', amountMinor: 300_000, varies: false, dueOn: '2026-12-20', repeat: 'once', remindDays: 0, payments: [] };
const spend = (merchant: string, minor: number, at = '2026-12-14T10:00', currency: 'AED' | 'INR' = 'AED'): Entry => ({
  id: 'e1',
  accountId: 'a1',
  kind: 'expense',
  money: { minor: -minor, currency },
  occurredAt: at,
  merchant,
  source: 'sms',
});

describe('bills: due dates', () => {
  it('repeats monthly, quarterly and yearly from the first due date, clamping short months', () => {
    expect(dueDatesBetween(rent, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    expect(dueDatesBetween({ ...dewa, repeat: 'quarterly' }, '2026-10-01', '2027-06-30')).toEqual(['2026-10-15', '2027-01-15', '2027-04-15']);
    expect(dueDatesBetween(ins, '2026-01-01', '2028-12-31')).toEqual(['2026-03-10', '2027-03-10', '2028-03-10']);
    expect(dueDatesBetween(once, '2026-01-01', '2027-12-31')).toEqual(['2026-12-20']);
    expect(dueDatesBetween(dewa, '2026-01-01', '2026-09-30')).toEqual([]);
  });

  it('finds the next and previous due dates', () => {
    expect(nextDueDate(dewa, '2026-12-07')).toBe('2026-12-15');
    expect(nextDueDate(dewa, '2026-12-15')).toBe('2026-12-15');
    expect(prevDueDate(dewa, '2026-12-15')).toBe('2026-11-15');
    expect(nextDueDate(rent, '2027-02-01')).toBe('2027-02-28');
    expect(nextDueDate(once, '2026-12-21')).toBeNull();
    expect(prevDueDate(once, '2026-12-21')).toBe('2026-12-20');
    expect(prevDueDate(dewa, '2026-10-15')).toBeNull();
    expect(nextDueDate(ins, '2026-12-07')).toBe('2027-03-10');
  });

  it('formats short dates', () => expect(shortDate('2026-12-05')).toBe('5 Dec'));
});

describe('bills: status', () => {
  const paidNov = markPaid(dewa, '2026-11-15', '2026-11-14', 43_000);
  it('flags the last missed cycle as overdue', () => {
    expect(billState(dewa, '2026-12-07')).toMatchObject({ status: 'overdue', due: '2026-11-15', daysLeft: -22 });
  });
  it('shows paid this cycle, then due soon as the next one nears', () => {
    expect(billState(paidNov, '2026-12-01')).toMatchObject({ status: 'paid', due: '2026-11-15', paid: { on: '2026-11-14' } });
    expect(billState(paidNov, '2026-12-10')).toMatchObject({ status: 'soon', due: '2026-12-15', daysLeft: 5 });
  });
  it('shows a cycle paid early as paid', () => {
    const early = markPaid(paidNov, '2026-12-15', '2026-12-09', 44_000);
    expect(billState(early, '2026-12-10')).toMatchObject({ status: 'paid', due: '2026-12-15' });
  });
  it('is upcoming when the first due date is far', () => {
    expect(billState(ins, '2026-01-01')).toMatchObject({ status: 'upcoming', due: '2026-03-10' });
  });
  it('handles a one-off before and after it is paid', () => {
    expect(billState(once, '2026-12-18').status).toBe('soon');
    expect(billState(once, '2026-12-21').status).toBe('overdue');
    expect(billState(markPaid(once, '2026-12-20', '2026-12-20', 300_000), '2026-12-21').status).toBe('paid');
  });
  it('marks and unmarks payments, replacing one for the same cycle', () => {
    const twice = markPaid(paidNov, '2026-11-15', '2026-11-16', 50_000, 'ent1');
    expect(twice.payments).toEqual([{ due: '2026-11-15', on: '2026-11-16', amountMinor: 50_000, entryId: 'ent1' }]);
    expect(unmarkPaid(twice, '2026-11-15').payments).toEqual([]);
  });
  it('uses the last paid amount for a varying bill with no usual amount', () => {
    expect(billAmount({ ...paidNov, amountMinor: 0 })).toBe(43_000);
    expect(billAmount({ ...dewa, amountMinor: 0 })).toBe(0);
  });
});

describe('bills: totals', () => {
  it('sums due, paid and overdue per currency', () => {
    const r = markPaid(rent, '2026-12-31', '2026-12-05', 900_000);
    const t = billTotals([markPaid(dewa, '2026-11-15', '2026-11-15', 40_000), r, once, ins], '2026-12-07');
    expect(t.AED).toEqual({ dueMinor: 45_000 + 900_000 + 300_000, dueCount: 3, paidMinor: 900_000, paidCount: 1, overdueMinor: 900_000, overdueCount: 1 });
    // Rent's November cycle was never marked, so it shows overdue.
    const t2 = billTotals([rent], '2026-12-07');
    expect(t2.AED!.overdueMinor).toBe(900_000);
    // The yearly insurance due in March was never marked either.
    expect(t.INR).toMatchObject({ dueCount: 0, overdueMinor: 1_200_000, overdueCount: 1 });
  });
});

describe('bills: matching a spend', () => {
  it('matches by merchant word and amount, to the nearest unpaid cycle', () => {
    expect(billKeywords(dewa)).toEqual(['dewa', 'electricity']);
    expect(billKeywords(rent)).toEqual(['emaar']);
    const m = matchBill(spend('DEWA Dubai', 47_210), [dewa, rent]);
    expect(m).toMatchObject({ bill: { id: 'b1' }, due: '2026-12-15', amountMinor: 47_210 });
  });
  it('needs a fixed bill amount within tolerance', () => {
    expect(matchBill(spend('EMAAR PROPERTIES', 900_000, '2026-12-30T09:00'), [rent])?.due).toBe('2026-12-31');
    expect(matchBill(spend('EMAAR PROPERTIES', 500_000, '2026-12-30T09:00'), [rent])).toBeNull();
  });
  it('skips other currencies, income, paid cycles and far dates', () => {
    expect(matchBill(spend('DEWA', 45_000, '2026-12-14T10:00', 'INR'), [dewa])).toBeNull();
    expect(matchBill({ ...spend('DEWA', 45_000), kind: 'income', money: { minor: 45_000, currency: 'AED' } }, [dewa])).toBeNull();
    const paid = markPaid(dewa, '2026-12-15', '2026-12-10', 45_000);
    expect(matchBill(spend('DEWA', 45_000), [paid])).toBeNull();
    expect(matchBill(spend('DEWA', 45_000, '2026-10-01T10:00'), [dewa])?.due).toBe('2026-10-15');
    expect(matchBill(spend('DEWA', 45_000, '2026-09-01T10:00'), [dewa])).toBeNull();
    expect(matchBill(spend('Carrefour', 45_000), [dewa])).toBeNull();
  });
});

describe('bills: reminders', () => {
  it('reminds before and on the next unpaid due date, future only', () => {
    const r = billReminders([dewa, once], '2026-12-07T08:00');
    expect(r.map((x) => [x.id, x.at])).toEqual([
      ['bill-b1-early', '2026-12-12T09:00'],
      ['bill-b1-day', '2026-12-15T09:00'],
      ['bill-b4-day', '2026-12-20T09:00'],
    ]);
    expect(r[0]!.title).toBe('Bill due in 3 days');
    expect(r[0]!.text).toContain('about AED 450');
  });
  it('skips a cycle paid early', () => {
    expect(billReminders([markPaid(dewa, '2026-12-15', '2026-12-06', 45_000)], '2026-12-07T08:00')).toEqual([]);
  });
});
