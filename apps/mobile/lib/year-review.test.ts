import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import type { CurrencyCode } from '@tijori/core';
import { alsoThisYear, headline, monthLabel, reviewText, reviewYears, yearReview } from './year-review';
import type { Deposit } from './investments';
import type { Person } from './persisted';

const spend = (at: string, minor: number, categoryId = 'dining', currency: CurrencyCode = 'AED') => anEntry({ kind: 'expense', amount: -minor, currency, categoryId, occurredAt: `${at}T12:00` });
const earn = (at: string, minor: number, currency: CurrencyCode = 'AED') => anEntry({ kind: 'income', amount: minor, currency, occurredAt: `${at}T09:00` });

const fd = (over: Partial<Deposit>): Deposit => ({ id: 'd', bank: 'HDFC', kind: 'FD', type: 'NRE', currency: 'INR', amountMinor: 1_00_000_00, ratePct: 7, startOn: '2025-03-01', termMonths: 12, autoRenew: false, remindDays: 7, ...over });
const person = (over: Partial<Person>): Person => ({ id: 'p', name: 'Sam', direction: 'give', money: { minor: 500_00, currency: 'AED' }, payments: [{ minor: 500_00, currency: 'AED' }], ...over });

describe('year review', () => {
  const entries = [
    anEntry({ kind: 'opening', amount: 10_000_00, occurredAt: '2026-01-01T00:00' }),
    earn('2026-01-25', 20_000_00),
    earn('2026-02-25', 20_000_00),
    spend('2026-01-03', 1_000_00, 'groceries'),
    spend('2026-01-03', 500_00, 'dining'),
    spend('2026-02-10', 3_000_00, 'dining'),
    spend('2026-02-11', 200_00, 'fuel'),
    anEntry({ kind: 'refund', amount: 700_00, occurredAt: '2026-02-12T10:00' }),
    anEntry({ kind: 'transfer', amount: -5_000_00, occurredAt: '2026-02-12T11:00' }),
    spend('2025-12-30', 9_999_00),
    earn('2026-03-01', 1_000_00, 'USD'),
    spend('2026-03-02', 250_00, 'fuel', 'USD'),
    spend('2026-04-02', 2_000_00, 'fuel', 'INR'),
  ];

  it('sums earned, spent less refunds, and saved per currency, picking the main one by earnings', () => {
    const r = yearReview({ entries, deposits: [], people: [], year: 2026, today: '2026-12-07' });
    const aed = r.main!;
    expect(aed.currency).toBe('AED');
    expect(aed.earnedMinor).toBe(40_000_00);
    expect(aed.spentMinor).toBe(4_700_00 - 700_00);
    expect(aed.savedMinor).toBe(36_000_00);
    expect(aed.savedPct).toBe(90);
    expect(aed.transactions).toBe(8);
    expect(aed.topCategory).toEqual({ id: 'dining', minor: 3_500_00 });
    expect(aed.biggestMonth).toEqual({ month: '2026-02', minor: 3_200_00 });
    expect(r.others.map((c) => c.currency)).toEqual(['USD', 'INR']);
    expect(r.others[1]!.savedPct).toBeNull();
    expect(r.others[1]!.savedMinor).toBe(-2_000_00);
  });

  it('counts no-spend days from the first entry or 1 January, up to today', () => {
    const r = yearReview({ entries, deposits: [], people: [], year: 2026, today: '2026-12-07' });
    // AED has entries before 2026, so from 1 Jan to 7 Dec: 341 days, 3 with spending.
    expect(r.main!.daysCounted).toBe(341);
    expect(r.main!.noSpendDays).toBe(338);
    // USD starts on 1 March: 282 days, 1 with spending.
    expect(r.others[0]!.daysCounted).toBe(282);
    expect(r.others[0]!.noSpendDays).toBe(281);
    // A past year counts to 31 December.
    const past = yearReview({ entries, deposits: [], people: [], year: 2025, today: '2026-12-07' });
    expect(past.main!.daysCounted).toBe(2);
    expect(past.main!.noSpendDays).toBe(1);
    expect(past.main!.savedPct).toBeNull();
  });

  it('counts matured FDs and friends who paid back in the year', () => {
    const deposits = [fd({ id: 'a' }), fd({ id: 'b', startOn: '2025-12-20' }), fd({ id: 'c', startOn: '2024-01-01' }), fd({ id: 'd', startOn: '2026-06-01', termMonths: 3 })];
    const people = [
      person({ id: '1' }),
      person({ id: '2', dueOn: '2026-05-01' }),
      person({ id: '3', dueOn: '2025-05-01' }),
      person({ id: '4', payments: [] }),
      person({ id: '5', payments: [{ minor: 100_00, currency: 'AED' }] }),
      person({ id: '6', direction: 'take' }),
    ];
    const r = yearReview({ entries, deposits, people, year: 2026, today: '2026-12-07' });
    // a matures 2026-03-01, d 2026-09-01; b matures after today, c in 2025.
    expect(r.fdsMatured).toBe(2);
    expect(r.friendsPaidBack).toBe(2);
    expect(alsoThisYear(r)).toEqual(['$750.00 saved in USD', 'Rs 2,000 overspent in INR', '2 FDs matured', '2 friends paid back']);
  });

  it('handles an empty year', () => {
    const r = yearReview({ entries: [], deposits: [], people: [], year: 2026, today: '2026-12-07' });
    expect(r).toEqual({ year: 2026, main: null, others: [], fdsMatured: 0, friendsPaidBack: 0 });
    expect(alsoThisYear(r)).toEqual([]);
    expect(reviewText(r, (id) => id)).toBe('My 2026 with Tijori');
  });

  it('lists years with entries, newest first', () => {
    expect(reviewYears(entries, '2026-12-07')).toEqual([2026, 2025]);
    expect(reviewYears([], '2027-01-02')).toEqual([2027]);
  });

  it('writes the headline and a share text', () => {
    const r = yearReview({ entries, deposits: [fd({})], people: [], year: 2026, today: '2026-12-07' });
    expect(headline(r.main!)).toBe('You saved AED 36,000.00');
    expect(headline(r.others[1]!)).toBe('You spent Rs 2,000 more than you earned');
    expect(monthLabel('2026-02')).toBe('February');
    expect(reviewText(r, (id) => (id === 'dining' ? 'Dining' : id))).toBe(
      [
        'My 2026 with Tijori',
        'You saved AED 36,000.00, 90% of what I earned in AED.',
        'Top category: Dining (AED 3,500.00)',
        'Biggest month: February (AED 3,200.00)',
        'No-spend days: 338',
        'Transactions: 8',
        'Also: $750.00 saved in USD · Rs 2,000 overspent in INR · 1 FD matured',
      ].join('\n'),
    );
  });
});
