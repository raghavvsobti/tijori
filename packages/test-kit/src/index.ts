import { money, type CurrencyCode } from '@tijori/core';
import type { Account, Entry, RawMessage } from '@tijori/core';

export * from './seeds';

let seq = 0;
const nextId = (prefix: string) => `${prefix}_${++seq}`;

/** Test factories. Every field has a sensible default; override only what the test is about. */
export function anAccount(over: Partial<Account> = {}): Account {
  return {
    id: nextId('acc'),
    profileId: 'me',
    currency: 'AED',
    kind: 'bank',
    institution: 'Emirates NBD',
    last4: '4821',
    smsSenders: ['ENBD'],
    ...over,
  };
}

export function anEntry(over: Partial<Entry> & { amount?: number; currency?: CurrencyCode } = {}): Entry {
  const { amount = -1000, currency = 'AED', ...rest } = over;
  return {
    id: nextId('ent'),
    accountId: 'acc_main',
    kind: amount < 0 ? 'expense' : 'income',
    money: money(amount, currency),
    occurredAt: '2026-11-27T12:00',
    source: 'manual',
    ...rest,
  };
}

export function aRawMessage(over: Partial<RawMessage> = {}): RawMessage {
  return { id: nextId('raw'), sender: 'ENBD', body: '', receivedAt: '2026-11-27T14:05', ...over };
}

/** Real-format bank messages used by unit, integration and E2E tests (E2E injects the same text). */
export const SMS = {
  enbdEnoc: 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.',
  enbdCarrefour: 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.',
  enbdAtm: 'ATM withdrawal of AED 500.00 with card ending 4821. Avl bal AED 8,765.00.',
  enbdOtp: 'Your OTP for transaction of AED 95.00 is 482913. Do not share.',
  chaseAmazon: 'Chase: $24.99 transaction at AMZN Mktp US on card ending 0917.',
  chaseBalance: 'Chase: Your available balance on account ending 0917 is $2,127.60.',
} as const;
