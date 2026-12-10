import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { biggest, freshIncome } from './celebrate';

const e = (id: string, kind: Entry['kind'], minor: number, at: string, source: Entry['source'] = 'sms'): Entry => ({ id, accountId: 'a', kind, money: { minor, currency: 'AED' }, occurredAt: at, source }) as Entry;

describe('freshIncome', () => {
  const now = '2026-12-10T11:00';
  it('finds new money in from the last two days', () => {
    const list = [
      e('sal', 'income', 2500000, '2026-12-10T09:00'),
      e('int', 'income', 85453, '2026-12-09T08:00'),
      e('old', 'income', 100, '2026-12-01T09:00'),
      e('spend', 'expense', -500, '2026-12-10T10:00'),
      e('move', 'transfer', 900, '2026-12-10T10:00'),
    ];
    expect(freshIncome(list, new Set(), now).map((x) => x.id)).toEqual(['sal', 'int']);
    expect(freshIncome(list, new Set(['sal']), now).map((x) => x.id)).toEqual(['int']);
    expect(biggest(freshIncome(list, new Set(), now))?.id).toBe('sal');
  });
  it('ignores future dates and refunds', () => {
    expect(freshIncome([e('f', 'income', 100, '2026-12-12T09:00'), e('r', 'refund', 100, '2026-12-10T09:00')], new Set(), now)).toEqual([]);
  });
});
