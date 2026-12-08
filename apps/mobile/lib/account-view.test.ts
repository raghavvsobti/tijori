import { describe, expect, it } from 'vitest';
import { money, type Entry } from '@tijori/core';
import { detailLines, flowOf } from './account-view';

const e = (id: string, at: string, minor: number, kind: Entry['kind'], accountId = 'a1'): Entry => ({ id, accountId, kind, money: money(minor, 'AED'), occurredAt: at, source: 'manual' });

describe('account view', () => {
  it('adds up one account between two dates', () => {
    const list = [
      e('i', '2026-12-01T10:00', 500000, 'income'),
      e('x', '2026-12-05T10:00', -12000, 'expense'),
      e('t1', '2026-12-06T10:00', -30000, 'transfer'),
      e('t2', '2026-12-07T10:00', 10000, 'transfer'),
      e('o', '2026-12-01T00:00', 99999, 'opening'),
      e('old', '2026-11-30T10:00', -5000, 'expense'),
      e('other', '2026-12-02T10:00', -7000, 'expense', 'a2'),
    ];
    expect(flowOf(list, 'a1', '2026-12-01', '2026-12-31')).toEqual({ earned: 500000, spent: 12000, transfersIn: 10000, transfersOut: 30000, count: 4 });
  });
  it('lists only the details that are filled', () => {
    const lines = detailLines({ institution: 'ADCB', currency: 'AED', last4: '1234', smsSenders: [] }, { holder: 'Raghav', iban: 'AE07' });
    expect(lines.map((l) => l.label)).toEqual(['Account holder', 'Bank', 'Account number', 'IBAN', 'Currency']);
    expect(lines.find((l) => l.label === 'Account number')!.value).toBe('••1234');
  });
});
