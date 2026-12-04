import { describe, expect, it } from 'vitest';
import { BANK_PROFILES } from './profiles';
import { findProfile, normalizeSender, parseBankSms, senderMatches } from './parse';
import { isDuplicate } from './dedupe';
import { money } from '../money/money';

const sms = (sender: string, body: string, receivedAt = '2026-11-27T14:05') => ({ id: 'r1', sender, body, receivedAt });

describe('parseBankSms · golden messages per bank', () => {
  it('Emirates NBD card purchase with available balance', () => {
    const r = parseBankSms(sms('ENBD', 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.'), BANK_PROFILES);
    expect(r).toEqual({
      type: 'transaction',
      bank: 'Emirates NBD',
      direction: 'debit',
      amount: money(9500, 'AED'),
      merchant: 'ENOC 1042',
      last4: '4821',
      availableBalance: money(926500, 'AED'),
    });
  });

  it('Emirates NBD salary credit', () => {
    const r = parseBankSms(sms('ENBD', 'Salary credit of AED 18,000.00 to account 4821. Avl bal AED 27,265.00.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'credit', amount: money(1800000, 'AED'), merchant: 'Salary' });
  });

  it('Emirates NBD refund is a credit', () => {
    const r = parseBankSms(sms('ENBD', 'Refund of AED 89.00 from NOON.COM to card 4821.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'credit', amount: money(8900, 'AED'), merchant: 'NOON.COM', isRefund: true });
  });

  it('Emirates NBD ATM withdrawal is flagged as cash', () => {
    const r = parseBankSms(sms('ENBD', 'ATM withdrawal of AED 500.00 with card ending 4821. Avl bal AED 8,765.00.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: money(50000, 'AED'), isAtm: true });
  });

  it('Mashreq card spend in its own format', () => {
    const r = parseBankSms(sms('Mashreq', 'Txn of 64.50 AED done via Mashreq card xx7702 at TALABAT on 27-NOV.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: money(6450, 'AED'), merchant: 'TALABAT', last4: '7702' });
  });

  it('Chase USD transaction', () => {
    const r = parseBankSms(sms('Chase', 'Chase: $24.99 transaction at AMZN Mktp US on card ending 0917.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: money(2499, 'USD'), merchant: 'AMZN Mktp US', last4: '0917' });
  });

  it('Chase balance-only message', () => {
    const r = parseBankSms(sms('Chase', 'Chase: Your available balance on account ending 0917 is $2,127.60.'), BANK_PROFILES);
    expect(r).toEqual({ type: 'balanceOnly', bank: 'Chase', last4: '0917', availableBalance: money(212760, 'USD') });
  });

  it('HDFC INR debit with Indian grouping', () => {
    const r = parseBankSms(sms('HDFCBK', 'Rs 1,50,000.00 debited from a/c **3306 on 27-11-26 to VPA mom@okhdfc. Avl Bal Rs 84,300.00'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: money(15000000, 'INR'), last4: '3306', availableBalance: money(8430000, 'INR') });
  });

  it('ICICI INR credit of interest', () => {
    const r = parseBankSms(sms('ICICIB', 'Rs 12,343.00 credited to a/c xx2209 on 01-Nov-26 towards FD interest.'), BANK_PROFILES);
    expect(r).toMatchObject({ type: 'transaction', direction: 'credit', amount: money(1234300, 'INR'), last4: '2209', merchant: 'FD interest' });
  });

  it('OTP messages are never transactions', () => {
    const r = parseBankSms(sms('ENBD', 'Your OTP for transaction of AED 95.00 is 482913. Do not share.'), BANK_PROFILES);
    expect(r).toEqual({ type: 'otp', bank: 'Emirates NBD' });
  });

  it('promotions are skipped', () => {
    const r = parseBankSms(sms('ENBD', 'Get 5% cashback on fuel this weekend with your Emirates NBD card! T&C apply.'), BANK_PROFILES);
    expect(r).toEqual({ type: 'promo', bank: 'Emirates NBD' });
  });

  it('unknown senders are ignored', () => {
    expect(parseBankSms(sms('AD-SHOP', 'Sale now on'), BANK_PROFILES)).toEqual({ type: 'ignored' });
  });

  it('a known sender with an unreadable format is unknown, not dropped', () => {
    expect(parseBankSms(sms('ENBD', 'Dear customer, your statement is ready.'), BANK_PROFILES)).toEqual({ type: 'unknown', bank: 'Emirates NBD' });
  });
});

describe('isDuplicate', () => {
  const base = { id: 'a', sender: 'ENBD', body: 'Purchase of AED 38.00 at CAREEM with card ending 4821.', receivedAt: '2026-11-26T18:00' };

  it('flags the same SMS received again within 10 minutes', () => {
    expect(isDuplicate({ ...base, id: 'b', receivedAt: '2026-11-26T18:02' }, [base])).toBe(true);
  });

  it('keeps the same purchase made again later', () => {
    expect(isDuplicate({ ...base, id: 'b', receivedAt: '2026-11-26T19:30' }, [base])).toBe(false);
  });

  it('keeps a different message', () => {
    expect(isDuplicate({ ...base, id: 'b', body: base.body.replace('38.00', '39.00') }, [base])).toBe(false);
  });
});

describe('normalizeSender and findProfile · carrier-routed sender IDs', () => {
  it.each([
    ['VM-HDFCBK-S', 'HDFCBK'],
    ['AD-HDFCBK', 'HDFCBK'],
    ['JD-ICICIB-T', 'ICICIB'],
    ['hdfcbk', 'HDFCBK'],
    ['ENBD', 'ENBD'],
    ['EmiratesNBD', 'EMIRATESNBD'],
    ['  CHASE ', 'CHASE'],
  ])('%s becomes %s', (input, expected) => {
    expect(normalizeSender(input)).toBe(expected);
  });

  it('matches an Indian bank under any routing prefix and suffix', () => {
    for (const sender of ['VM-HDFCBK-S', 'AD-HDFCBK', 'JD-HDFCBK', 'HDFCBK']) {
      expect(findProfile(sender, BANK_PROFILES)?.bank).toBe('HDFC');
      expect(senderMatches(sender, 'HDFCBK')).toBe(true);
    }
  });

  it('does not match a different bank', () => {
    expect(senderMatches('VM-ICICIB-S', 'HDFCBK')).toBe(false);
    expect(findProfile('AD-PROMO', BANK_PROFILES)).toBeUndefined();
  });
});
