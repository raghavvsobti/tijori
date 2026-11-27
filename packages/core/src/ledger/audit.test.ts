import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { money } from '../money/money';
import { auditStatement } from './audit';

describe('auditStatement', () => {
  const entries = [
    anEntry({ id: 'e1', amount: -14_230, occurredAt: '2026-10-03T13:42' }),
    anEntry({ id: 'e2', amount: -8_600, occurredAt: '2026-10-22T18:00', merchant: 'Spinneys' }),
    anEntry({ id: 'e3', amount: -3_800, occurredAt: '2026-10-25T09:10' }),
  ];
  const lines = [
    { id: 'l1', date: '2026-10-04', amount: money(-14_230, 'AED'), description: 'CARREFOUR' },
    { id: 'l2', date: '2026-10-22', amount: money(-6_800, 'AED'), description: 'SPINNEYS' },
    { id: 'l3', date: '2026-10-14', amount: money(-30_000, 'AED'), description: 'ANNUAL FEE' },
    { id: 'l4', date: '2026-10-25', amount: money(-3_800, 'AED'), description: 'CAREEM' },
  ];

  it('matches on amount within ±2 days and lists what is missing or differs', () => {
    const r = auditStatement(lines, entries);
    expect(r.matched.map((m) => m.lineId)).toEqual(['l1', 'l4']);
    expect(r.missingInApp.map((l) => l.id)).toEqual(['l3']);
    expect(r.amountDiffers).toEqual([{ lineId: 'l2', entryId: 'e2', statement: money(-6_800, 'AED'), app: money(-8_600, 'AED') }]);
    expect(r.matchedPct).toBe(50);
  });

  it('uses each entry once', () => {
    const twice = [lines[0]!, { ...lines[0]!, id: 'l1b' }];
    expect(auditStatement(twice, entries).matched).toHaveLength(1);
  });
});
