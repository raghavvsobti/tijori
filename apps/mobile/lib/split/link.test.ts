import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { ledgerMatches } from './link';

const e = (id: string, minor: number, at: string, kind: Entry['kind'] = 'expense'): Entry => ({ id, accountId: 'a', kind, money: { minor, currency: 'AED' }, occurredAt: at, source: 'manual' }) as Entry;

describe('ledgerMatches', () => {
  const entries = [
    e('far', -9000, '2026-12-01T10:00'),
    e('near', -4500, '2026-12-10T10:00'),
    e('in', 4500, '2026-12-11T10:00', 'income'),
    e('old', -4500, '2026-06-01T10:00'),
    e('open', -4500, '2026-12-10T10:00', 'opening'),
    e('usd', -4500, '2026-12-10T10:00'),
  ];
  (entries[5] as { money: { minor: number; currency: string } }).money.currency = 'USD';
  it('finds money out, closest amount first', () => {
    expect(ledgerMatches(entries, { currency: 'AED', amountMinor: 4500, iPaid: true, today: '2026-12-21' }).map((x) => x.id)).toEqual(['near', 'far']);
  });
  it('finds money in when you got paid', () => {
    expect(ledgerMatches(entries, { currency: 'AED', amountMinor: 4500, iPaid: false, today: '2026-12-21' }).map((x) => x.id)).toEqual(['in']);
  });
  it('limits the list', () => {
    expect(ledgerMatches(entries, { currency: 'AED', amountMinor: 4500, iPaid: true, today: '2026-12-21', max: 1 })).toHaveLength(1);
  });
});
