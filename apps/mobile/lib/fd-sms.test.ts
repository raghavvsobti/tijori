import { describe, expect, it } from 'vitest';
import { DEFAULT_FD_WORDS, defaultFdWords, monthsBetween, parseBankDate, readFdMessage, readTerm } from './fd-sms';

describe('reading FD messages', () => {
  it('parses bank dates', () => {
    expect(parseBankDate('14-12-2026')).toBe('2026-12-14');
    expect(parseBankDate('14/12/26')).toBe('2026-12-14');
    expect(parseBankDate('14-Dec-2026')).toBe('2026-12-14');
    expect(parseBankDate('5 December 2027')).toBe('2027-12-05');
    expect(parseBankDate('2026-12-14')).toBe('2026-12-14');
    expect(parseBankDate('14-13-2026')).toBeUndefined();
  });

  it('reads an Indian FD booking', () => {
    const m = readFdMessage('Your Fixed Deposit No. XXXX4521 for Rs 5,00,000.00 has been opened at 7.25% p.a. Maturity date 14-12-2027. -HDFC Bank', DEFAULT_FD_WORDS, 'INR');
    expect(m).toEqual({ event: 'opened', amountMinor: 50_000_000, ratePct: 7.25, maturesOn: '2027-12-14', ref: '4521' });
  });

  it('reads Liv Goals with the bank’s own word', () => {
    const words = defaultFdWords('Liv');
    expect(words).toContain('Goal');
    const m = readFdMessage('Your Goal "Japan trip" has been created with AED 10,000.00 at 4.25% p.a. It matures on 20 Jan 2027.', words, 'AED');
    expect(m).toMatchObject({ event: 'opened', amountMinor: 1_000_000, ratePct: 4.25, maturesOn: '2027-01-20' });
    expect(readFdMessage('Your Goal has been created with AED 10,000.00', DEFAULT_FD_WORDS, 'AED')).toBeNull();
  });

  it('reads maturity and renewal', () => {
    expect(readFdMessage('Your FD 004521 has matured. Rs 5,37,248.00 credited to your a/c XX1234', DEFAULT_FD_WORDS, 'INR')).toMatchObject({ event: 'matured', amountMinor: 53_724_800 });
    expect(readFdMessage('Your term deposit no 4521 has been renewed for 12 months at 7.10%, maturing on 14/12/2028', DEFAULT_FD_WORDS, 'INR')).toMatchObject({ event: 'renewed', ratePct: 7.1, maturesOn: '2028-12-14' });
  });

  it('reads the term, and does not take "Auto Renewal: N" for a renewal', () => {
    const body = (tail: string) => `Your FD no. X7311 is booked for INR 50000 for a tenure of 15M 0D at 6.50%. Nomination Registered: Y, Auto Renewal: ${tail} - Axis Bank`;
    expect(readFdMessage(body('N'), DEFAULT_FD_WORDS, 'INR')).toEqual({ event: 'opened', amountMinor: 5_000_000, ratePct: 6.5, termMonths: 15, autoRenew: false, ref: '7311' });
    expect(readFdMessage(body('Y'), DEFAULT_FD_WORDS, 'INR')).toMatchObject({ event: 'opened', autoRenew: true });
    expect(readFdMessage('Your FD no 7311 has been auto renewed for 12 months at 7%', DEFAULT_FD_WORDS, 'INR')).toMatchObject({ event: 'renewed', termMonths: 12 });
  });

  it('reads terms in the forms banks use', () => {
    expect(readTerm('for a tenure of 1Y 3M 10D at 7%')).toEqual({ termMonths: 15, termDays: 10 });
    expect(readTerm('for 444 days at 7%')).toEqual({ termMonths: 0, termDays: 444 });
    expect(readTerm('Tenure: 1 year and 6 months')).toEqual({ termMonths: 18, termDays: 0 });
    expect(readTerm('for a period of 24 months')).toEqual({ termMonths: 24, termDays: 0 });
    expect(readTerm('booked for INR 50000 at 7%')).toBeUndefined();
    expect(readTerm('booked for 50000 at 7%')).toBeUndefined();
  });

  it('ignores spends and other messages that mention none of the words', () => {
    expect(readFdMessage('Rs 450 debited from a/c XX1234 to Swiggy', DEFAULT_FD_WORDS, 'INR')).toBeNull();
    expect(readFdMessage('Earn 7.5% on a Fixed Deposit! Apply now', DEFAULT_FD_WORDS, 'INR')).toBeNull();
  });

  it('counts months between dates', () => {
    expect(monthsBetween('2026-12-14', '2027-12-14')).toBe(12);
    expect(monthsBetween('2026-12-06', '2027-06-05')).toBe(6);
  });
});
