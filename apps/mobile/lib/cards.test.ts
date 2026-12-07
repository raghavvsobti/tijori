import { describe, expect, it } from 'vitest';
import type { Account, Entry } from '@tijori/core';
import { cardDueDate, cardReminders, cycleEntries, cycleSpend, cycleWindow, outstandingOf, utilisation } from './cards';

const card: Account = { id: 'c1', profileId: 'me', currency: 'AED', kind: 'card', institution: 'ENBD', last4: '4321', smsSenders: [] };
const bank: Account = { ...card, id: 'k1', kind: 'bank' };
const e = (id: string, kind: Entry['kind'], minor: number, at: string, accountId = 'c1'): Entry => ({ id, accountId, kind, money: { minor, currency: 'AED' }, occurredAt: at, source: 'sms' });

describe('cards', () => {
  it('works out the cycle from the statement day', () => {
    expect(cycleWindow(20, '2026-12-07')).toEqual({ start: '2026-11-21', end: '2026-12-20' });
    expect(cycleWindow(20, '2026-12-20')).toEqual({ start: '2026-11-21', end: '2026-12-20' });
    expect(cycleWindow(20, '2026-12-21')).toEqual({ start: '2026-12-21', end: '2027-01-20' });
    expect(cycleWindow(31, '2027-02-10')).toEqual({ start: '2027-02-01', end: '2027-02-28' });
    expect(cycleWindow(30, '2027-03-05')).toEqual({ start: '2027-03-01', end: '2027-03-30' });
    expect(cycleWindow(undefined, '2026-11-07')).toEqual({ start: '2026-11-01', end: '2026-11-30' });
  });

  it('sums the cycle spend less refunds, ignoring payments and other accounts', () => {
    const w = cycleWindow(20, '2026-12-07');
    const entries = [
      e('1', 'expense', -10_000, '2026-11-20T10:00'), // last cycle
      e('2', 'expense', -25_000, '2026-11-21T10:00'),
      e('3', 'refund', 5_000, '2026-12-01T10:00'),
      e('4', 'transfer', 100_000, '2026-12-02T10:00'),
      e('5', 'expense', -7_000, '2026-12-03T10:00', 'k1'),
      e('6', 'opening', -50_000, '2026-11-25T10:00'),
    ];
    expect(cycleSpend(entries, 'c1', w)).toBe(20_000);
    expect(cycleEntries(entries, 'c1', w).map((x) => x.id)).toEqual(['4', '3', '2']);
  });

  it('works out utilisation and what is available', () => {
    expect(outstandingOf(-125_000)).toBe(125_000);
    expect(outstandingOf(3_000)).toBe(0);
    expect(utilisation(125_000, 500_000)).toEqual({ pct: 25, availableMinor: 375_000 });
    expect(utilisation(600_000, 500_000)).toEqual({ pct: 120, availableMinor: 0 });
    expect(utilisation(1, undefined)).toBeNull();
  });

  it('finds the payment due date', () => {
    const s = { statementDay: 20, dueDay: 15 };
    expect(cardDueDate(s, '2026-12-07')).toBe('2026-12-15'); // for the 20 Nov statement
    expect(cardDueDate(s, '2026-12-16')).toBe('2027-01-15'); // paid window passed, next statement's
    expect(cardDueDate(s, '2026-12-25')).toBe('2027-01-15');
    expect(cardDueDate({ statementDay: 5, dueDay: 28 }, '2026-12-07')).toBe('2026-12-28');
    expect(cardDueDate({ dueDay: 3 }, '2026-12-07')).toBe('2027-01-03');
    expect(cardDueDate({ statementDay: 5 }, '2026-12-07')).toBeNull();
  });

  it('reminds 3 days before and on the due day, for card accounts only', () => {
    const r = cardReminders([card, bank], { c1: { statementDay: 20, dueDay: 15 }, k1: { dueDay: 10 } }, '2026-12-07T08:00');
    expect(r.map((x) => [x.id, x.at])).toEqual([
      ['card-c1-early', '2026-12-12T09:00'],
      ['card-c1-day', '2026-12-15T09:00'],
    ]);
    expect(r[0]!.text).toBe('Pay your ENBD ••4321 card by 15 Dec.');
    expect(cardReminders([card], {}, '2026-12-07T08:00')).toEqual([]);
  });
});
