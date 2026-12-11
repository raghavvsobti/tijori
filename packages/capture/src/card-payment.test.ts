import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, money, profilesFor, type Account } from '@tijori/core';
import { aRawMessage, anAccount } from '@tijori/test-kit';
import { MemoryStore } from './memory-store';
import { processMessage } from './pipeline';

const enbd = anAccount({ id: 'enbd', currency: 'AED', institution: 'Emirates NBD', kind: 'bank', smsSenders: ['EmiratesNBD'] });
const card = anAccount({ id: 'card', currency: 'AED', institution: 'ENBD Card', kind: 'card', last4: '2119', smsSenders: ['EmiratesNBD'] });
const BODY = 'AED 2,019.87 has been deducted from your account 012XXX93XXX01 towards payment of your Credit Card ending 2119.';
const CARD_SIDE = 'Payment of AED 2,019.87 received towards your Credit Card ending 2119. Thank you.';

function setup(accounts: Account[]) {
  const store = new MemoryStore(accounts, [], [], [...DEFAULT_CATEGORIES]);
  let n = 0;
  const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor(accounts) };
  return { store, ctx };
}
const msg = (body: string, at = '2026-12-11T14:42') => aRawMessage({ sender: 'EmiratesNBD', body, receivedAt: at });

describe('credit card bill payments', () => {
  it('are a transfer out of the bank, never a spend to categorise, when the card is not tracked', () => {
    const { store, ctx } = setup([enbd]);
    expect(processMessage(msg(BODY), ctx)).toBe('saved');
    expect(store.candidates()).toHaveLength(0);
    expect(store.entries()).toEqual([expect.objectContaining({ accountId: 'enbd', kind: 'transfer', money: money(-201987, 'AED'), merchant: 'Credit card ••2119 payment', categoryId: 'own-transfer' })]);
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'card-payment' }));
  });

  it('take the money off the bank, not the card, and pay the card down when it is tracked', () => {
    const { store, ctx } = setup([enbd, card]);
    expect(processMessage(msg(BODY), ctx)).toBe('saved');
    const legs = store.entries();
    expect(legs).toHaveLength(2);
    expect(legs.find((e) => e.accountId === 'enbd')).toMatchObject({ money: money(-201987, 'AED'), kind: 'transfer' });
    expect(legs.find((e) => e.accountId === 'card')).toMatchObject({ money: money(201987, 'AED'), kind: 'transfer', merchant: 'From Emirates NBD' });
    expect(new Set(legs.map((e) => e.transferId)).size).toBe(1);
  });

  it('count the card side message once, after or before the bank side', () => {
    const after = setup([enbd, card]);
    processMessage(msg(BODY), after.ctx);
    processMessage(msg(CARD_SIDE, '2026-12-11T14:43'), after.ctx);
    expect(after.store.entries()).toHaveLength(2);
    expect(after.store.candidates()).toHaveLength(0);

    const before = setup([enbd, card]);
    expect(processMessage(msg(CARD_SIDE, '2026-12-11T14:41'), before.ctx)).toBe('saved');
    expect(processMessage(msg(BODY), before.ctx)).toBe('saved');
    const legs = before.store.entries();
    expect(legs).toHaveLength(2);
    expect(legs.map((e) => e.accountId).sort()).toEqual(['card', 'enbd']);
    expect(new Set(legs.map((e) => e.transferId)).size).toBe(1);
    expect(before.store.candidates()).toHaveLength(0);
  });

  it('leave a purchase on the card a normal spend', () => {
    const { store, ctx } = setup([enbd, card]);
    expect(processMessage(msg('Purchase of AED 95.00 at ENOC with card ending 2119.'), ctx)).toBe('candidate');
    expect(store.candidates()[0]).toMatchObject({ accountId: 'card', money: money(-9500, 'AED') });
  });
});
