import { describe, expect, it } from 'vitest';
import { money, type Account, type Entry } from '@tijori/core';
import { dailyBalances, estimatePot, interestPaid, potLinks } from './pots';

const e = (id: string, at: string, minor: number, kind: Entry['kind'] = 'transfer'): Entry => ({ id, accountId: 'pot', kind, money: money(minor, 'AED'), occurredAt: at, source: 'manual' });
const s = { ratePct: 3.6, basis: 360 as const };

describe('savings pot', () => {
  it('keeps the end of day balance for each day', () => {
    const list = [e('a', '2026-11-20T10:00', 1000000), e('b', '2026-12-03T09:00', 500000), e('c', '2026-12-03T18:00', -200000)];
    expect(dailyBalances(list, 'pot', '2026-12-01', '2026-12-04').map((d) => d.minor)).toEqual([1000000, 1000000, 1300000, 1300000]);
  });
  it('estimates the month: so far plus the rest at the balance now', () => {
    // AED 100,000 all month at 3.6% / 360 = AED 10 a day.
    const list = [e('a', '2026-11-01T10:00', 10000000)];
    const est = estimatePot(list, 'pot', s, '2026-12-10');
    expect(est.soFarMinor).toBe(10 * 1000);
    expect(est.daysLeft).toBe(21);
    expect(est.monthEndMinor).toBe(31 * 1000);
    expect(est.paidOn).toBe('2027-01-01');
    expect(est.lastMonthMinor).toBe(30 * 1000);
    expect(est.yearMinor).toBe(360000);
  });
  it('a top up today earns from today', () => {
    const list = [e('a', '2026-12-10T08:00', 3600000)];
    expect(estimatePot(list, 'pot', s, '2026-12-10').soFarMinor).toBe(360);
  });
  it('counts interest paid and links pots to their bank', () => {
    expect(interestPaid([e('i', '2026-12-01T06:00', 3000, 'income')], 'pot', '2026-12-01', '2026-12-31')).toBe(3000);
    const pot: Account = { id: 'pot', profileId: 'me', currency: 'AED', kind: 'pot', institution: 'Liv Goals', smsSenders: [] };
    expect(potLinks([pot], { pot: { ...s, parentId: 'liv' } })).toEqual([{ potId: 'pot', parentId: 'liv' }]);
    expect(potLinks([pot], { pot: s })).toEqual([]);
  });
});
