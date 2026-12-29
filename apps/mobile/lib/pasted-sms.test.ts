import { describe, expect, it } from 'vitest';
import type { Account, Category, Entry } from '@tijori/core';
import { profilesWithTemplates } from './bank-config';
import { accountIn, messageDate, messageTime, readPasted, type PasteContext } from './pasted-sms';

const accounts: Account[] = [
  { id: 'cash', profileId: 'me', currency: 'AED', kind: 'cash', institution: 'Cash', smsSenders: [] },
  { id: 'enbd', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Emirates NBD', last4: '4821', smsSenders: ['EmiratesNBD'] },
  { id: 'card', profileId: 'me', currency: 'AED', kind: 'card', institution: 'Emirates NBD', last4: '7733', smsSenders: ['EmiratesNBD'] },
  { id: 'axis', profileId: 'me', currency: 'INR', kind: 'bank', institution: 'Axis Bank', last4: '1129', smsSenders: ['AXISBK'] },
  { id: 'coop', profileId: 'me', currency: 'INR', kind: 'bank', institution: 'Saraswat', smsSenders: [] },
];
const categories: Category[] = [
  { id: 'dining', name: 'Dining', kind: 'expense' },
  { id: 'fuel', name: 'Fuel', kind: 'expense' },
  { id: 'salary', name: 'Salary', kind: 'income' },
];
const ctx = (o: Partial<PasteContext> = {}): PasteContext => ({ accounts, categories, entries: [], waiting: [], profiles: profilesWithTemplates(accounts, {}), now: '2026-12-29T15:25', ...o });
const read = (body: string, o: Partial<PasteContext> = {}) => readPasted(body, ctx(o));

describe('a pasted bank message', () => {
  it('fills a card spend from its digits, day and time', () => {
    expect(read('Purchase of AED 95.50 with Credit Card ending 7733 at KARAK HOUSE, DUBAI on 27/12/2026 14:35. Avl Cr. Limit is AED 9,000.00')).toMatchObject({
      type: 'filled',
      kind: 'expense',
      sure: true,
      account: { id: 'card' },
      amountMinor: 9550,
      merchant: 'KARAK HOUSE',
      date: '2026-12-27',
      time: '14:35',
    });
  });

  it('reads an Indian debit and a credit', () => {
    expect(read('INR 450.00 debited from A/c no. XX1129 on 26-12-26 to Zoom Cafe. Avl Bal INR 5,000.00 - Axis Bank')).toMatchObject({ kind: 'expense', account: { id: 'axis' }, amountMinor: 45000, date: '2026-12-26' });
    expect(read('INR 9,000.00 credited to your Axis Bank account on 25-Dec-26')).toMatchObject({ kind: 'income', account: { id: 'axis' }, amountMinor: 900000, date: '2026-12-25' });
  });

  it('works for an account with no SMS names, and by currency when no account is named', () => {
    expect(read('Rs 120.00 debited from your Saraswat account to Milk Shop')).toMatchObject({ account: { id: 'coop' }, amountMinor: 12000, sure: true });
    expect(read('Rs 120.00 debited to Milk Shop')).toMatchObject({ account: { id: 'axis' }, sure: false });
  });

  it('converts another currency and keeps the first amount', () => {
    const r = read('Purchase of USD 25.00 with Credit Card ending 7733 at APP STORE');
    expect(r).toMatchObject({ account: { id: 'card' }, amountMinor: 9181 });
    expect(r.type === 'filled' && r.note).toContain('USD 25.00');
  });

  it('picks the category the shop had before', () => {
    const before: Entry = { id: 'e', accountId: 'card', kind: 'expense', money: { minor: -100, currency: 'AED' }, occurredAt: '2026-11-01T10:00', source: 'manual', merchant: 'KARAK HOUSE', categoryId: 'dining' };
    expect(read('Purchase of AED 95.50 with Credit Card ending 7733 at KARAK HOUSE', { entries: [before, { ...before, id: 'e2' }] })).toMatchObject({ categoryId: 'dining' });
  });

  it('says when Tijori has the payment, saved or waiting', () => {
    const body = 'Purchase of AED 95.50 with Credit Card ending 7733 at KARAK HOUSE on 27/12/2026';
    const e: Entry = { id: 'e', accountId: 'card', kind: 'expense', money: { minor: -9550, currency: 'AED' }, occurredAt: '2026-12-27T10:00', source: 'sms', merchant: 'Karak' };
    expect(read(body, { entries: [e] })).toMatchObject({ same: { merchant: 'Karak', date: '2026-12-27', waiting: false } });
    expect(read(body, { entries: [{ ...e, occurredAt: '2026-12-20T10:00' }] })).not.toHaveProperty('same');
    expect(read(body, { waiting: [{ id: 'c', rawMessageId: 'r', accountId: 'card', money: e.money, occurredAt: e.occurredAt, suggestedCategoryId: undefined }] })).toMatchObject({ same: { waiting: true } });
  });

  it('knows what is not a plain spend', () => {
    expect(read('Your FD no. X7311 is booked for INR 50000 for a tenure of 15M 0D at 6.50% - Axis Bank')).toMatchObject({ type: 'special', kind: 'deposit', account: { id: 'axis' } });
    expect(read('AED 500.00 has been deducted from your account ending 4821 towards payment of your Credit Card ending 7733')).toMatchObject({ type: 'special', kind: 'card-bill' });
    expect(read('AED 300.00 withdrawn from ATM with card ending 4821 on 27/12/2026')).toMatchObject({ type: 'special', kind: 'cash', at: '2026-12-27T12:00' });
    expect(read('123456 is your OTP for a payment of AED 95.00 on card ending 7733')).toEqual({ type: 'none', reason: 'code' });
    expect(read('See you at 8 tonight?')).toEqual({ type: 'none', reason: 'unreadable' });
    expect(read('')).toEqual({ type: 'none', reason: 'unreadable' });
  });
});

describe('days, times and accounts in a message', () => {
  it('reads the day forms banks use, and no future or old ones', () => {
    const today = '2026-12-29';
    for (const t of ['on 27-12-26 at', 'on 27/12/2026', 'on 27.12.2026', '27Dec26', '27-Dec-2026', '27 December 2026', '2026-12-27 10:00']) expect(messageDate(t, today)).toBe('2026-12-27');
    for (const t of ['due 05/01/2027', 'since 01/01/2020', 'on 31/02/2026', 'Ref 612345678901', 'AED 27.12']) expect(messageDate(t, today)).toBeUndefined();
  });
  it('reads the time', () => {
    expect(messageTime('at 02:35 PM')).toBe('14:35');
    expect(messageTime('at 12:05 am')).toBe('00:05');
    expect(messageTime('27/12/2026 18:20:11')).toBe('18:20');
    expect(messageTime('no time')).toBeUndefined();
  });
  it('does not take a year or an amount for account digits', () => {
    const a = [{ ...accounts[3]!, institution: 'Other', last4: '2026' }];
    expect(accountIn('INR 2026 debited on 27/12/2026', a)).toBeUndefined();
    expect(accountIn('A/c XX2026 debited', a)?.id).toBe('axis');
  });
});
