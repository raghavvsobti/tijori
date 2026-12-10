import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { findSubscriptions, subscriptionTotals } from './subscriptions';

let n = 0;
const pay = (merchant: string, minor: number, day: string): Entry => ({ id: `e${++n}`, accountId: 'a', kind: 'expense', money: { minor: -minor, currency: 'AED' }, occurredAt: `${day}T10:00`, source: 'sms', merchant });

describe('subscription radar', () => {
  const entries = [
    pay('NETFLIX.COM', 3900, '2026-09-12'),
    pay('Netflix.com 8823', 3900, '2026-10-12'),
    pay('NETFLIX.COM', 4500, '2026-11-12'),
    // a shop visited at random
    pay('CARREFOUR', 14000, '2026-10-01'),
    pay('CARREFOUR', 9000, '2026-10-09'),
    pay('CARREFOUR', 21000, '2026-11-20'),
    // yearly
    pay('ICLOUD', 36000, '2025-11-30'),
    pay('ICLOUD', 36000, '2026-11-30'),
    // stopped in summer
    pay('GYM NATION', 20000, '2026-04-01'),
    pay('GYM NATION', 20000, '2026-05-01'),
    pay('GYM NATION', 20000, '2026-06-01'),
  ];
  const subs = findSubscriptions(entries, '2026-12-10');

  it('finds monthly and yearly charges, and skips random shopping', () => {
    expect(subs.map((s) => s.name)).toEqual(['NETFLIX.COM', 'ICLOUD', 'GYM NATION']);
  });
  it('flags a price rise and says when the next charge is due', () => {
    expect(subs[0]).toMatchObject({ every: 'month', lastMinor: 4500, prevMinor: 3900, raised: true, nextOn: '2026-12-13', quiet: false });
  });
  it('spreads a yearly charge over 12 months and leaves out one that went quiet', () => {
    expect(subs[1]).toMatchObject({ every: 'year', monthlyMinor: 3000, nextOn: '2027-11-30' });
    expect(subs[2]).toMatchObject({ quiet: true });
    expect(subscriptionTotals(subs)).toEqual({ AED: 7500 });
  });
});
