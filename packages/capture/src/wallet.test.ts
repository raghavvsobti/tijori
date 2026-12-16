import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, money, profilesFor, type Account } from '@tijori/core';
import { aRawMessage, anAccount } from '@tijori/test-kit';
import { MemoryStore } from './memory-store';
import { processMessage } from './pipeline';

const enbd = anAccount({ id: 'enbd', currency: 'AED', institution: 'Emirates NBD', kind: 'bank', smsSenders: ['EmiratesNBD'] });
const card = anAccount({ id: 'card', currency: 'AED', institution: 'Share Visa', kind: 'card', last4: '2119', smsSenders: ['EmiratesNBD'] });
const TAP = 'Al Rajwa Restaurant (Raghuvanshi) AED 14.00 with Share Visa Signature Credit Card ••2119';

function setup(accounts: Account[]) {
  const store = new MemoryStore(accounts, [], [], [...DEFAULT_CATEGORIES]);
  let n = 0;
  const ctx = { store, trackingOn: true, newId: (p: string) => `${p}_${++n}`, profiles: profilesFor(accounts) };
  return { store, ctx };
}
const wallet = (body: string, at = '2026-12-16T22:04') => aRawMessage({ sender: 'GWALLET', body, receivedAt: at });

describe('Google Wallet taps', () => {
  it('become a spend on the card with the same last 4 digits, with no linking', () => {
    const { store, ctx } = setup([enbd, card]);
    expect(processMessage(wallet(TAP), ctx)).toBe('candidate');
    expect(store.candidates()[0]).toMatchObject({ accountId: 'card', money: money(-1400, 'AED') });
  });

  it('are skipped when no card has those digits', () => {
    const { store, ctx } = setup([enbd]);
    expect(processMessage(wallet(TAP), ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(0);
  });

  it('keep two equal taps as two spends', () => {
    const { store, ctx } = setup([card]);
    processMessage(wallet(TAP), ctx);
    processMessage(wallet(TAP, '2026-12-16T22:06'), ctx);
    expect(store.candidates()).toHaveLength(2);
  });

  it('count a tap and the bank SMS for it once', () => {
    const { store, ctx } = setup([enbd, card]);
    processMessage(wallet(TAP), ctx);
    expect(processMessage(aRawMessage({ sender: 'EmiratesNBD', body: 'Purchase of AED 14.00 at AL RAJWA REST with card ending 2119.', receivedAt: '2026-12-16T22:05' }), ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(1);
  });

  it('leave a tap abroad to the bank SMS, which has the charged amount', () => {
    const { store, ctx } = setup([card]);
    expect(processMessage(wallet('Starbucks $6.20 with Visa ••2119'), ctx)).toBe('skipped');
    expect(store.candidates()).toHaveLength(0);
  });
});
