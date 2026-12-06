import { describe, expect, it } from 'vitest';
import { parseBankSms } from '@tijori/core';
import { findFields, learnTemplate, matchTemplate, templateFd, templatePattern, type SmsTemplate } from './sms-template';

const make = (kind: SmsTemplate['kind'], sample: string, merchant?: string): SmsTemplate => ({ id: 't', kind, sample, pattern: learnTemplate(sample, kind, findFields(sample, kind, merchant)) });

describe('teaching Tijori a bank message', () => {
  it('learns an FD booking and reads the next one with new values', () => {
    const t = make('fd-opened', 'Dear Customer, FD A/c XXXXXX4521 opened for INR 2,00,000.00 @ 7.10% p.a., matures on 05-01-2028. Ref 99812. -SBI');
    expect(findFields(t.sample, t.kind).map((f) => [f.name, f.value])).toEqual([
      ['ref', '4521'],
      ['amount', '2,00,000.00'],
      ['rate', '7.10'],
      ['maturity', '05-01-2028'],
    ]);
    const next = templateFd(t, 'Dear Customer, FD A/c XXXXXX7788 opened for INR 50,000.00 @ 6.80% p.a., matures on 12-06-2027. Ref 10234. -SBI', 'INR');
    expect(next).toEqual({ event: 'opened', amountMinor: 5_000_000, ratePct: 6.8, maturesOn: '2027-06-12', ref: '7788' });
  });

  it('does not match a different kind of message', () => {
    const t = make('fd-opened', 'FD A/c XXXX4521 opened for INR 2,00,000.00 @ 7.10% p.a., matures on 05-01-2028');
    expect(matchTemplate(t, 'Rs 450 debited from A/c XX1234 to Swiggy')).toBeNull();
  });

  it('turns a spend template into a pipeline pattern with the shop name', () => {
    const t = make('spend', 'Txn of AED 95.00 done on Card ending 4821 at ENOC 1042 on 27-Nov-26. Avl bal AED 9,265.00', 'ENOC 1042');
    const pattern = templatePattern(t)!;
    const r = parseBankSms(
      { id: 'r', sender: 'LIV', body: 'Txn of AED 12.50 done on Card ending 4821 at Starbucks Marina on 06-Dec-26. Avl bal AED 9,100.00', receivedAt: '2026-12-06T10:00' },
      [{ bank: 'Liv', senders: ['LIV'], currency: 'AED', otp: /(?!)/, promo: /(?!)/, patterns: [pattern] }],
    );
    expect(r).toMatchObject({ type: 'transaction', direction: 'debit', amount: { minor: 1_250 }, merchant: 'Starbucks Marina', last4: '4821' });
  });

  it('survives a broken pattern', () => {
    expect(matchTemplate({ id: 'x', kind: 'spend', sample: '', pattern: '(' }, 'anything')).toBeNull();
    expect(templatePattern({ id: 'x', kind: 'spend', sample: '', pattern: '(' })).toBeNull();
    expect(templateFd({ id: 'x', kind: 'spend', sample: '', pattern: '.*' }, 'x', 'AED')).toBeNull();
  });
});
