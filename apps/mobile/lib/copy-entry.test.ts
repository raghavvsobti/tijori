import { describe, expect, it } from 'vitest';
import type { Category, Entry } from '@tijori/core';
import { canCopy, copyParams } from './copy-entry';

const cats: Category[] = [{ id: 'dining', name: 'Dining', kind: 'expense' }];
const e: Entry = {
  id: 'e1',
  accountId: 'enbd',
  kind: 'expense',
  money: { minor: -125050, currency: 'AED' },
  occurredAt: '2026-12-01T10:00',
  source: 'sms',
  rawMessageId: 'r1',
  merchant: 'Karak House',
  categoryId: 'dining',
  note: 'Team lunch',
};

describe('duplicating an entry', () => {
  it('carries what was paid, not when or which message', () => {
    expect(copyParams(e, cats)).toEqual({ kind: 'expense', account: 'enbd', amount: '1250.50', copyOf: '2026-12-01', merchant: 'Karak House', category: 'dining', about: 'Team lunch' });
  });
  it('leaves out a deleted category and the exchange note', () => {
    const p = copyParams({ ...e, categoryId: 'gone', note: 'Charged as USD 25.00. The amount here is an estimate.' }, cats);
    expect(p).not.toHaveProperty('category');
    expect(p).not.toHaveProperty('about');
  });
  it('only for spends and income', () => {
    expect(canCopy(e)).toBe(true);
    expect(canCopy({ kind: 'transfer', transferId: 't' })).toBe(false);
    expect(canCopy({ kind: 'refund' })).toBe(false);
  });
});
