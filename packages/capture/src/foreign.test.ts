import { describe, expect, it } from 'vitest';
import { profilesFor, type Account, type CategoryRule } from '@tijori/core';
import { fixForeignSpends, processMessage, type CaptureContext } from './pipeline';
import { MemoryStore } from './memory-store';

const card: Account = { id: 'cc', profileId: 'me', currency: 'AED', kind: 'card', institution: 'Test card', last4: '4821', smsSenders: ['EmiratesNBD'] };
const raw = (id = 'm1') => ({
  id,
  sender: 'EmiratesNBD',
  body: 'Purchase of USD 25.00 with Credit Card ending 4821 at APP *Store, example.com. Avl Cr. Limit is AED 12,000.00. Pls refer stmt for exact amt',
  receivedAt: '2026-11-27T10:00',
});
const setup = (rules: CategoryRule[] = [], rate?: CaptureContext['rate'], account = card) => {
  let n = 0;
  const store = new MemoryStore([account], rules, [], [{ id: 'fun', name: 'Entertainment', kind: 'expense' }]);
  const ctx: CaptureContext = { store, trackingOn: true, newId: (p) => `${p}_${++n}`, profiles: profilesFor([account]), ...(rate ? { rate } : {}) };
  return { store, ctx };
};

describe('a dollar spend on a dirham card', () => {
  it('is converted at the live rate, or at the fixed rate when there is none', () => {
    const a = setup();
    expect(processMessage(raw(), a.ctx)).toBe('candidate');
    expect(a.store.candidates()[0]!.money).toEqual({ minor: -9_181, currency: 'AED' });
    const b = setup([], () => 3.7);
    processMessage(raw(), b.ctx);
    expect(b.store.candidates()[0]!.money).toEqual({ minor: -9_250, currency: 'AED' });
  });

  it('keeps the dollar amount on an entry saved by a rule', () => {
    const { store, ctx } = setup([{ id: 'r', categoryId: 'fun', keywords: ['app'] }]);
    expect(processMessage(raw(), ctx)).toBe('saved');
    expect(store.entries()[0]).toMatchObject({ money: { minor: -9_181, currency: 'AED' }, note: 'Charged as USD 25.00. The amount here is an estimate.' });
  });

  it('is left out, not guessed, when no rate is known', () => {
    const { store, ctx } = setup([], undefined, { ...card, currency: 'INR' });
    expect(processMessage(raw(), ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(0);
  });
});

describe('fixForeignSpends', () => {
  it('corrects what was kept as AED 25.00, once, and leaves an amount the person typed', () => {
    const { store, ctx } = setup();
    const wrong = { money: { minor: -2_500, currency: 'AED' as const }, accountId: 'cc', occurredAt: '2026-11-27T10:00' };
    for (const id of ['m1', 'm2', 'm3']) store.saveMessage(raw(id));
    store.saveCandidate({ ...wrong, id: 'c', rawMessageId: 'm1', suggestedCategoryId: undefined });
    store.saveEntry({ ...wrong, id: 'e', rawMessageId: 'm2', kind: 'expense', source: 'sms' });
    store.saveEntry({ ...wrong, id: 'typed', money: { minor: -9_420, currency: 'AED' }, rawMessageId: 'm3', kind: 'expense', source: 'sms' });
    expect(fixForeignSpends(ctx)).toBe(2);
    expect(store.candidates()[0]!.money.minor).toBe(-9_181);
    expect(store.entries().find((e) => e.id === 'e')).toMatchObject({ money: { minor: -9_181 }, note: 'Charged as USD 25.00. The amount here is an estimate.' });
    expect(store.entries().find((e) => e.id === 'typed')!.money.minor).toBe(-9_420);
    expect(fixForeignSpends(ctx)).toBe(0);
  });
});
