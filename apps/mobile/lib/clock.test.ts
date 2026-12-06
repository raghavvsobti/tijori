import { describe, expect, it } from 'vitest';
import { balanceOf } from '@tijori/core';
import { anEntry } from '@tijori/test-kit';
import { balanceAsOf, nowLocal } from './clock';

describe('clock', () => {
  it('uses local wall-clock time, not UTC', () => {
    const d = new Date(2026, 11, 6, 12, 38, 20);
    expect(nowLocal(d)).toBe('2026-12-06T12:38');
  });

  it('counts an expense logged this very minute in the balance', () => {
    const d = new Date(2026, 11, 6, 12, 38, 20);
    const e = anEntry({ accountId: 'a', kind: 'expense', money: { minor: -9_500, currency: 'AED' }, occurredAt: nowLocal(d) });
    expect(balanceOf('a', 'AED', [e], balanceAsOf(d)).minor).toBe(-9_500);
  });
});
