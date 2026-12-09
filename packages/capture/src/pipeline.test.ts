/**
 * Integration tests: the full capture pipeline over an in-memory store.
 * Each test mirrors an end-to-end journey (E2E-xx) so failures show up here first, in milliseconds.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { money } from '@tijori/core';
import { profilesFor } from '@tijori/core';
import { SMS, aRawMessage, anAccount, anEntry } from '@tijori/test-kit';
import { MemoryStore } from './memory-store';
import { processMessage, type CaptureContext } from './pipeline';

let n = 0;
const newId = (p: string) => `${p}_${++n}`;

const enbd = anAccount({ id: 'enbd', last4: '4821', smsSenders: ['ENBD'] });
const cash = anAccount({ id: 'cash', kind: 'cash', institution: 'Cash wallet', smsSenders: [] });
const chase = anAccount({ id: 'chase', currency: 'USD', institution: 'Chase', last4: '0917', smsSenders: ['Chase'] });
const opening = [
  anEntry({ id: 'open-enbd', accountId: 'enbd', kind: 'opening', amount: 936_000, occurredAt: '2026-11-01T00:00' }),
  anEntry({ id: 'open-chase', accountId: 'chase', kind: 'opening', amount: 214_000, currency: 'USD', occurredAt: '2026-11-01T00:00' }),
];

let store: MemoryStore;
let ctx: CaptureContext;

beforeEach(() => {
  store = new MemoryStore([enbd, cash, chase], [], [...opening]);
  ctx = { store, trackingOn: true, newId };
});

describe('capture pipeline', () => {
  it('E2E-02 · a debit SMS becomes a candidate with amount, merchant and balance check', () => {
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('candidate');
    expect(store.candidates()[0]).toMatchObject({ accountId: 'enbd', money: money(-9_500, 'AED'), merchant: 'ENOC 1042' });
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'balance-check', check: { status: 'match', gap: money(0, 'AED') } }));
  });

  it('E2E-03 · an "Always use" rule saves straight to the category with no prompt', () => {
    store = new MemoryStore([enbd, cash], [{ id: 'r1', categoryId: 'fuel', keywords: ['ENOC'] }], [...opening]);
    ctx = { ...ctx, store };
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('saved');
    expect(store.saved.at(-1)).toMatchObject({ categoryId: 'fuel', kind: 'expense', source: 'sms' });
    expect(store.candidates()).toHaveLength(0);
  });

  it('E2E-04 · OTPs are skipped and the same SMS twice is one candidate', () => {
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdOtp }), ctx)).toBe('skipped');
    const first = aRawMessage({ sender: 'ENBD', body: SMS.enbdCarrefour, receivedAt: '2026-11-27T13:42' });
    const again = aRawMessage({ sender: 'ENBD', body: SMS.enbdCarrefour, receivedAt: '2026-11-27T13:44' });
    processMessage(first, ctx);
    expect(processMessage(again, ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(1);
    expect(
      store
        .events()
        .filter((e) => e.type === 'skipped')
        .map((e) => 'reason' in e && e.reason),
    ).toEqual(['otp', 'duplicate']);
  });

  it('E2E-05 · nothing is read while tracking is off', () => {
    ctx = { ...ctx, trackingOn: false };
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('skipped');
    expect(store.messages).toHaveLength(0);
  });

  it('E2E-06 · a balance-only SMS that disagrees raises a drift of −$12.40', () => {
    expect(processMessage(aRawMessage({ sender: 'Chase', body: SMS.chaseBalance }), ctx)).toBe('balance-checked');
    expect(store.events().at(-1)).toEqual({ type: 'balance-check', accountId: 'chase', check: { status: 'drift', gap: money(-1_240, 'USD') } });
  });

  it('E4 · an ATM withdrawal moves money from the bank to the cash wallet as one transfer', () => {
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdAtm }), ctx)).toBe('saved');
    const legs = store.saved.filter((e) => e.kind === 'transfer');
    expect(legs.map((e) => [e.accountId, e.money.minor])).toEqual([
      ['enbd', -50_000],
      ['cash', 50_000],
    ]);
    expect(legs[0]!.transferId).toBe(legs[1]!.transferId);
  });

  it('pairs a refund with its purchase and copies the category', () => {
    store.saveEntry(anEntry({ id: 'noon', accountId: 'enbd', merchant: 'NOON.COM', amount: -8_900, categoryId: 'shopping', occurredAt: '2026-11-22T10:00' }));
    processMessage(aRawMessage({ sender: 'ENBD', body: 'Refund of AED 89.00 from NOON.COM to card 4821.', receivedAt: '2026-11-26T11:40' }), ctx);
    expect(store.saved.at(-1)).toMatchObject({ kind: 'refund', categoryId: 'shopping', money: money(8_900, 'AED') });
    expect(store.events().at(-1)).toMatchObject({ type: 'refund-paired', originalId: 'noon' });
  });

  it('ignores messages from senders not linked to any account', () => {
    expect(processMessage(aRawMessage({ sender: 'AD-PROMO', body: 'Sale!' }), ctx)).toBe('skipped');
    expect(store.events().at(-1)).toMatchObject({ reason: 'unknown-account' });
  });

  it('matches an account whose sender ID arrives with a carrier prefix and suffix', () => {
    const hdfc = anAccount({ id: 'hdfc', currency: 'INR', institution: 'HDFC', last4: '1234', smsSenders: ['HDFCBK'] });
    const s = new MemoryStore([hdfc], [], [], []);
    const body = 'Rs 450.00 debited from a/c **1234 on 27-11-26';
    const outcome = processMessage(aRawMessage({ sender: 'VM-HDFCBK-S', body }), { store: s, trackingOn: true, newId: (p) => `${p}_1` });
    expect(outcome).toBe('candidate');
    expect(s.candidates()[0]?.money).toEqual(money(-45000, 'INR'));
  });

  it('counts a UPI app notification and the bank SMS for the same payment once', () => {
    const sbi = anAccount({ id: 'sbi', currency: 'INR', institution: 'SBI', smsSenders: ['SBIINB', 'GPAY'] });
    const s = new MemoryStore([sbi], [], [], []);
    const ctx = { store: s, trackingOn: true, newId: (p: string) => `${p}_${Math.random().toString(36).slice(2)}`, profiles: profilesFor([sbi]) };
    expect(processMessage(aRawMessage({ id: 'n1', sender: 'GPAY', body: 'PUSHKAR SHARMA paid you ₹501.00', receivedAt: '2026-12-06T15:20' }), ctx)).toBe('candidate');
    expect(processMessage(aRawMessage({ id: 's1', sender: 'VM-SBIINB-S', body: 'Your A/c XX1234 is credited with Rs 501.00 on 06-12-26 by UPI', receivedAt: '2026-12-06T15:21' }), ctx)).toBe('skipped');
    expect(s.candidates()).toHaveLength(1);
    // the same amount again, much later, is a new payment
    expect(processMessage(aRawMessage({ id: 's2', sender: 'VM-SBIINB-S', body: 'Your A/c XX1234 is credited with Rs 501.00 on 06-12-26 by UPI ref 2', receivedAt: '2026-12-06T18:00' }), ctx)).toBe('candidate');
  });

  it('keeps two equal UPI payments a few minutes apart as two, and each bank SMS echo merges once', () => {
    const sbi = anAccount({ id: 'sbi', currency: 'INR', institution: 'SBI', smsSenders: ['SBIINB', 'GPAY'] });
    const s = new MemoryStore([sbi], [], [], []);
    let n = 0;
    const ctx = { store: s, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([sbi]) };
    const gpay = (id: string, at: string) => aRawMessage({ id, sender: 'GPAY', body: 'PUSHKAR SHARMA paid you ₹1.00 Tap to view.', receivedAt: at });
    const sms = (id: string, at: string) => aRawMessage({ id, sender: 'VM-SBIINB-S', body: `Your A/c XX1234 is credited with Rs 1.00 on 06-12-26 by UPI ref ${id}`, receivedAt: at });
    expect(processMessage(gpay('g1', '2026-12-06T16:55'), ctx)).toBe('candidate');
    expect(processMessage(gpay('g2', '2026-12-06T16:58'), ctx)).toBe('candidate');
    expect(processMessage(sms('s1', '2026-12-06T16:56'), ctx)).toBe('skipped');
    expect(processMessage(sms('s2', '2026-12-06T16:59'), ctx)).toBe('skipped');
    expect(s.candidates()).toHaveLength(2);
    expect(s.events().filter((e) => e.type === 'echo')).toHaveLength(2);
    // a third bank SMS with no UPI twin is its own payment
    expect(processMessage(sms('s3', '2026-12-06T17:00'), ctx)).toBe('candidate');
  });
});

describe('savings pot', () => {
  const pot = anAccount({ id: 'pot', kind: 'pot', institution: 'Liv Goals', smsSenders: [] });
  beforeEach(() => {
    store = new MemoryStore([enbd, cash, pot], [], [...opening]);
    ctx = { store, trackingOn: true, newId, pots: [{ potId: 'pot', parentId: 'enbd' }] };
  });
  it('a debit that names the goal is a transfer into the pot, not spending', () => {
    const body = SMS.enbdEnoc.replace('ENOC 1042', 'Goal Account');
    expect(processMessage(aRawMessage({ sender: 'ENBD', body }), ctx)).toBe('saved');
    expect(store.candidates()).toHaveLength(0);
    const legs = store.saved.slice(-2);
    expect(legs.map((e) => [e.accountId, e.kind, e.money.minor])).toEqual([
      ['enbd', 'transfer', -9_500],
      ['pot', 'transfer', 9_500],
    ]);
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'pot-transfer' }));
  });
  it('the Liv goal SMS becomes a transfer of AED 28,550 into the pot', () => {
    const liv = anAccount({ id: 'liv', institution: 'Liv', last4: '5401', smsSenders: ['Liv'] });
    store = new MemoryStore([liv, pot], [], [anEntry({ id: 'o', accountId: 'liv', kind: 'opening', amount: 2_880_114, occurredAt: '2026-11-01T00:00' })]);
    ctx = { store, trackingOn: true, newId, profiles: profilesFor([liv]), pots: [{ potId: 'pot', parentId: 'liv' }] };
    const body = 'AED 28,550.00 has been debited from your account no. 095XXX69XXX01 RULE TRANSFER TO SAVE FOR SOMETHING ELSE WITH ONE-. The available balance is AED 251.14.';
    expect(processMessage(aRawMessage({ sender: 'Liv', body }), ctx)).toBe('saved');
    expect(store.saved.slice(-2).map((e) => [e.accountId, e.money.minor])).toEqual([
      ['liv', -2_855_000],
      ['pot', 2_855_000],
    ]);
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'balance-check', check: expect.objectContaining({ status: 'match' }) }));
  });
  it('other debits on the bank stay normal', () => {
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('candidate');
  });
  it('custom words replace the default ones', () => {
    ctx = { ...ctx, pots: [{ potId: 'pot', parentId: 'enbd', keywords: ['ENOC'] }] };
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('saved');
    expect(store.saved.at(-1)).toMatchObject({ accountId: 'pot', money: money(9_500, 'AED') });
  });
});
