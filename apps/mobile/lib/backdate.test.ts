import { describe, expect, it } from 'vitest';
import { balanceOf } from '@tijori/core';
import { anEntry } from '@tijori/test-kit';
import { anchorAfter, keepBalance } from './backdate';

describe('logging a past entry without moving today’s balance', () => {
  const opening = anEntry({ id: 'o', accountId: 'enbd', kind: 'opening', money: { minor: 1_000_000, currency: 'AED' }, occurredAt: '2026-11-01T09:00' });
  const update = anEntry({ id: 'u', accountId: 'enbd', kind: 'adjustment', money: { minor: 2_000_000, currency: 'AED' }, occurredAt: '2026-12-06T12:00' });

  it('finds the latest balance anchor after the entry date', () => {
    expect(anchorAfter([opening, update], 'enbd', '2026-12-01T09:00')?.id).toBe('u');
    expect(anchorAfter([opening, update], 'enbd', '2026-10-01T09:00')?.id).toBe('u');
    expect(anchorAfter([opening, update], 'enbd', '2026-12-06T13:00')).toBeUndefined();
    expect(anchorAfter([opening, update], 'other', '2026-12-01T09:00')).toBeUndefined();
  });

  it('keeps the balance the user typed while the salary joins the history', () => {
    const before = balanceOf('enbd', 'AED', [opening, update], '2026-12-06T23:59').minor;
    const salary = anEntry({ id: 's', accountId: 'enbd', kind: 'income', money: { minor: 1_600_000, currency: 'AED' }, occurredAt: '2026-12-01T09:00' });
    const after = balanceOf('enbd', 'AED', [opening, keepBalance(update, salary), salary], '2026-12-06T23:59').minor;
    expect(after).toBe(before);
    expect(keepBalance(update, salary).money.minor).toBe(400_000);
  });
});
