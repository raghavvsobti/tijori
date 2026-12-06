import { describe, expect, it } from 'vitest';
import { DEFAULT_FD_WORDS, defaultFdWords, monthsBetween, parseBankDate, readFdMessage } from './fd-sms';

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

  it('ignores spends and other messages that mention none of the words', () => {
    expect(readFdMessage('Rs 450 debited from a/c XX1234 to Swiggy', DEFAULT_FD_WORDS, 'INR')).toBeNull();
    expect(readFdMessage('Earn 7.5% on a Fixed Deposit! Apply now', DEFAULT_FD_WORDS, 'INR')).toBeNull();
  });

  it('counts months between dates', () => {
    expect(monthsBetween('2026-12-14', '2027-12-14')).toBe(12);
    expect(monthsBetween('2026-12-06', '2027-06-05')).toBe(6);
  });
});
