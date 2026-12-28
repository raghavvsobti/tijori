import { describe, expect, it } from 'vitest';
import type { Account } from '../ledger/types';
import { genericProfile, profilesFor } from './generic';
import { parseBankSms } from './parse';

const parse = (body: string, currency: 'AED' | 'INR' | 'USD' = 'INR', sender = 'VM-SBIINB') => parseBankSms({ id: 'r', sender, body, receivedAt: '2026-11-27T10:00' }, [genericProfile('Bank', [sender], currency)]);

describe('genericProfile · common bank alert shapes', () => {
  it.each([
    ['Dear Customer, Rs.450.00 debited from A/c XX1234 on 27Nov26 to VPA swiggy@icici (UPI Ref 1234). -SBI', 'debit', 45_000, '1234'],
    ['INR 2,499.00 spent on Axis Bank Card no. XX4821 at AMAZON on 27-11-26. Avl Lmt INR 50,000', 'debit', 249_900, '4821'],
    ['Your A/c XX9012 is credited with Rs 50,000.00 on 27-11-26 by NEFT SALARY. Avl Bal Rs 1,20,000.00', 'credit', 5_000_000, '9012'],
    ['Rs 5,000 withdrawn at ATM from A/c XX1234 on 27-11. Avl Bal Rs 10,000', 'debit', 500_000, '1234'],
    ['Refund of Rs 299.00 credited to your card XX4821 from FLIPKART', 'credit', 29_900, '4821'],
  ])('%s', (body, direction, minor, last4) => {
    const r = parse(body);
    expect(r).toMatchObject({ type: 'transaction', direction, amount: { minor, currency: 'INR' }, last4 });
  });

  it('reads a UAE purchase with merchant and balance', () => {
    const r = parse('Purchase of AED 95.00 at ENOC 1042 with Debit Card ending 4821. Avl Bal AED 9,265.00', 'AED', 'ADCBAlert');
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', merchant: 'ENOC 1042', last4: '4821', availableBalance: { minor: 926_500 } });
  });

  it('reads a US card alert', () => {
    expect(parse('A $24.99 transaction was made at AMZN Mktp US on card ending 7781.', 'USD', 'BofA')).toMatchObject({
      type: 'transaction',
      direction: 'debit',
      amount: { minor: 2_499, currency: 'USD' },
      merchant: 'AMZN Mktp US',
    });
  });

  it('flags OTPs and promos, and leaves other text unreadable', () => {
    expect(parse('123456 is your OTP for txn of Rs 500 at AMAZON').type).toBe('otp');
    expect(parse('Get a pre-approved loan of Rs 5,00,000 today!').type).toBe('promo');
    expect(parse('Your cheque book has been dispatched.').type).toBe('unknown');
  });
});

describe('profilesFor', () => {
  const acct = (institution: string, smsSenders: string[], kind: Account['kind'] = 'bank'): Account => ({ id: institution, profileId: 'me', currency: 'INR', kind, institution, smsSenders });

  it('adds a general profile for a bank with no hand-written one, once', () => {
    const p = profilesFor([acct('SBI', ['SBIINB']), acct('HDFC', ['HDFCBK']), acct('Cash', [], 'cash')]);
    expect(p.filter((x) => x.bank === 'SBI')).toHaveLength(1);
    expect(p.filter((x) => x.bank === 'HDFC')).toHaveLength(1);
  });

  it('gives a known bank the general patterns as a fallback', () => {
    const hdfc = profilesFor([])!.find((x) => x.bank === 'HDFC')!;
    const r = parseBankSms({ id: 'r', sender: 'AD-HDFCBK', body: 'Sent Rs.120.00 From HDFC Bank A/C *1234 To ZOMATO On 27/11/26', receivedAt: '2026-11-27T10:00' }, [hdfc]);
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: { minor: 12_000 } });
  });
});

describe('a card charged in another currency', () => {
  const ENBD = 'Purchase of USD 25.00 with Credit Card ending 4821 at APP *Store, example.com. Avl Cr. Limit is AED 12,000.00. Pls refer stmt for exact amt';
  const read = (body: string) => parseBankSms({ id: 'r', sender: 'EmiratesNBD', body, receivedAt: '2026-11-27T10:00' }, profilesFor([]));

  it('reads the currency in the message, not the one the bank usually uses', () => {
    expect(read(ENBD)).toMatchObject({ type: 'transaction', direction: 'debit', amount: { minor: 2_500, currency: 'USD' }, last4: '4821', merchant: 'APP *Store' });
    expect(read(ENBD.replace('USD 25.00', 'AED 25.00'))).toMatchObject({ amount: { minor: 2_500, currency: 'AED' } });
    expect(read(ENBD.replace('USD 25.00', 'Dhs. 25.00'))).toMatchObject({ amount: { minor: 2_500, currency: 'AED' } });
  });

  it('never takes a currency it does not keep, or the card limit, for the amount', () => {
    for (const c of ['EUR', 'GBP', 'SAR', 'THB']) expect(read(ENBD.replace('USD', c)).type).toBe('unknown');
  });
});
