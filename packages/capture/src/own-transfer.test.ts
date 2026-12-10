import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, money, profilesFor } from '@tijori/core';
import { aRawMessage, anAccount } from '@tijori/test-kit';
import { MemoryStore } from './memory-store';
import { processMessage } from './pipeline';

const hdfc = anAccount({ id: 'hdfc', currency: 'INR', institution: 'HDFC', last4: '1234', smsSenders: ['HDFCBK'] });
const sbi = anAccount({ id: 'sbi', currency: 'INR', institution: 'SBI', last4: '5678', smsSenders: ['SBIINB'] });

function setup() {
  const store = new MemoryStore([hdfc, sbi], [], [], [...DEFAULT_CATEGORIES]);
  let n = 0;
  const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([hdfc, sbi]) };
  return { store, ctx };
}
const out = (at: string, amount = '2,000.00') => aRawMessage({ sender: 'VM-HDFCBK-S', body: `Rs ${amount} debited from a/c **1234 on 10-12-26`, receivedAt: at });
const inn = (at: string, amount = '2,000.00') => aRawMessage({ sender: 'VM-SBIINB-S', body: `Your A/c XX5678 is credited with Rs ${amount} on 10-12-26 by NEFT`, receivedAt: at });

describe('own account transfers', () => {
  it('pairs a debit and the same credit on another own account into one transfer', () => {
    const { store, ctx } = setup();
    expect(processMessage(out('2026-12-10T22:26'), ctx)).toBe('candidate');
    expect(processMessage(inn('2026-12-10T22:27'), ctx)).toBe('saved');
    expect(store.candidates()).toHaveLength(0);
    const legs = store.entries().filter((e) => e.kind === 'transfer');
    expect(legs.map((e) => e.money)).toEqual(expect.arrayContaining([money(-200000, 'INR'), money(200000, 'INR')]));
    expect(new Set(legs.map((e) => e.transferId)).size).toBe(1);
    expect(legs.every((e) => e.categoryId === 'own-transfer')).toBe(true);
    expect(store.entries().some((e) => e.kind === 'expense' || e.kind === 'income')).toBe(false);
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'own-transfer' }));
  });

  it('pairs with an already saved spend too', () => {
    const { store, ctx } = setup();
    processMessage(out('2026-12-10T10:00'), ctx);
    const c = store.candidates()[0]!;
    store.removeCandidate(c.id);
    store.saveEntry({ id: 'e1', accountId: 'hdfc', kind: 'expense', money: c.money, occurredAt: c.occurredAt, source: 'sms', categoryId: 'shopping' });
    expect(processMessage(inn('2026-12-10T10:05'), ctx)).toBe('saved');
    expect(store.entries().find((e) => e.id === 'e1')).toMatchObject({ kind: 'transfer', categoryId: 'own-transfer' });
  });

  it('leaves a different amount, or one hours later, alone', () => {
    const { store, ctx } = setup();
    processMessage(out('2026-12-10T10:00'), ctx);
    expect(processMessage(inn('2026-12-10T10:02', '2,000.50'), ctx)).toBe('candidate');
    expect(processMessage(inn('2026-12-10T14:00'), ctx)).toBe('candidate');
    expect(store.candidates()).toHaveLength(3);
  });
});

describe('savings goal moves', () => {
  const liv = anAccount({ id: 'liv', currency: 'AED', institution: 'Liv', last4: '9001', smsSenders: ['Liv'] });
  const body = 'AED 6,000.00 has been debited from your account no. 095XXX69XXX01 RULE TRANSFER TO SAVE FOR SOMETHING ELSE WITH ONE-. The available balance is AED 251.14.';

  it('a goal move with no pot set up is a transfer, not spending', () => {
    const store = new MemoryStore([liv], [], [], [...DEFAULT_CATEGORIES]);
    let n = 0;
    const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([liv]) };
    expect(processMessage(aRawMessage({ sender: 'Liv', body, receivedAt: '2026-12-10T22:59' }), ctx)).toBe('saved');
    expect(store.candidates()).toHaveLength(0);
    expect(store.entries()[0]).toMatchObject({ kind: 'transfer', money: money(-600000, 'AED'), merchant: 'To savings goal', categoryId: 'own-transfer' });
  });

  it('a pot named after the bank is linked to it without setup, so the money lands in the pot', () => {
    const pot = anAccount({ id: 'pot', currency: 'AED', kind: 'pot', institution: 'Liv Goal', smsSenders: [] });
    const store = new MemoryStore([liv, pot], [], [], [...DEFAULT_CATEGORIES]);
    let n = 0;
    const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([liv]), pots: [{ potId: 'pot', parentId: 'liv' }] };
    processMessage(aRawMessage({ sender: 'Liv', body, receivedAt: '2026-12-10T22:59' }), ctx);
    expect(store.entries().find((e) => e.accountId === 'pot')?.money).toEqual(money(600000, 'AED'));
  });
});

describe('one bank, two messages for one payment', () => {
  const liv = anAccount({ id: 'liv', currency: 'AED', institution: 'Liv', last4: '9001', smsSenders: ['Liv'] });
  const setupLiv = () => {
    const store = new MemoryStore([liv], [], [], [...DEFAULT_CATEGORIES]);
    let n = 0;
    return { store, ctx: { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([liv]) } };
  };
  const debit = (at: string, bal = '4,251.54', amt = '2,000.00') =>
    aRawMessage({ sender: 'Liv', body: `AED ${amt} has been debited from your account no. 095XXX69XXX01 AE4502600012XXX93XXX01. The available balance is AED ${bal}.`, receivedAt: at });
  const notice = (at: string) => aRawMessage({ sender: 'Liv', body: 'Fund Transfer through Liv of AED 2,000.00 to AE4502600012XXX93XXX01 has been debited from your account.', receivedAt: at });

  it('counts Liv’s transfer notice and its debit SMS once', () => {
    const { store, ctx } = setupLiv();
    processMessage(notice('2026-12-10T22:26'), ctx);
    expect(processMessage(debit('2026-12-10T22:26'), ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(1);
  });

  it('keeps two real payments of the same amount, worded the same', () => {
    const { store, ctx } = setupLiv();
    processMessage(debit('2026-12-10T22:26', '4,251.54'), ctx);
    processMessage(debit('2026-12-10T22:28', '2,251.54'), ctx);
    expect(store.candidates()).toHaveLength(2);
  });
});

describe('Liv, 10 Dec: the real messages', () => {
  const liv = anAccount({ id: 'liv', currency: 'AED', institution: 'Liv', last4: '5401', smsSenders: ['Liv'] });
  const pot = anAccount({ id: 'pot', currency: 'AED', kind: 'pot', institution: 'Liv Goal', smsSenders: [] });
  const enbd = anAccount({ id: 'enbd', currency: 'AED', institution: 'Emirates NBD', last4: '4821', smsSenders: ['ENBD'] });
  const send = 'AED 2,000.00 has been debited from your account no. 095XXX69XXX01 MOBILE BANKING TRANSFER TO AE45026000012XXX93XXX-01. The available balance is AED 6,251.14.';
  const notice = 'Dear Customer, AED 2,000.00 has been deducted from your account 5401 for Fund Transfer through Liv app.';
  const goal = 'AED 6,000.00 has been debited from your account no. 095XXX69XXX01 RULE TRANSFER TO SAVE FOR SOMETHING ELSE WITH ONE-. The available balance is AED 251.14.';

  for (const keywords of [undefined, ['transfer']]) {
    it(`one 2,000 out, nothing into the goal for it, the 6,000 into the goal (pot keywords: ${keywords ?? 'none'})`, () => {
      const store = new MemoryStore([liv, pot, enbd], [], [], [...DEFAULT_CATEGORIES]);
      let n = 0;
      const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor([liv, enbd]), pots: [{ potId: 'pot', parentId: 'liv', ...(keywords ? { keywords } : {}) }] };
      processMessage(aRawMessage({ sender: 'Liv', body: send, receivedAt: '2026-12-10T22:26' }), ctx);
      processMessage(aRawMessage({ sender: 'Liv', body: notice, receivedAt: '2026-12-10T22:26' }), ctx);
      processMessage(aRawMessage({ sender: 'Liv', body: goal, receivedAt: '2026-12-10T22:59' }), ctx);
      const livMoves = [...store.entries(), ...store.candidates()].filter((e) => e.accountId === 'liv').map((e) => e.money.minor);
      expect(livMoves.sort()).toEqual([-200000, -600000].sort());
      expect(
        store
          .entries()
          .filter((e) => e.accountId === 'pot')
          .map((e) => e.money.minor),
      ).toEqual([600000]);
    });
  }
});
