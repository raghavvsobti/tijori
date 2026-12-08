import { describe, expect, it } from 'vitest';
import { emiReminders, blockedOn, emiFor, monthlyOn, totalPayable, emisLeft, endsOn, loanRows, nextEmi, outstandingMinor, type Loan } from './loans';

const loan: Loan = { id: 'l1', name: 'Phone EMI', currency: 'AED', emiMinor: 20000, day: 5, left: 10, asOf: '2026-12-08' };

describe('loans and EMIs', () => {
  it('counts instalments left and what is owed', () => {
    expect(emisLeft(loan, '2026-12-08')).toBe(10);
    expect(emisLeft(loan, '2027-01-05')).toBe(10);
    expect(emisLeft(loan, '2027-01-06')).toBe(9);
    expect(outstandingMinor(loan, '2027-03-10')).toBe(7 * 20000);
    expect(emisLeft(loan, '2030-01-01')).toBe(0);
  });

  it('finds the next EMI and the last one', () => {
    expect(nextEmi(loan, '2026-12-08')).toBe('2027-01-05');
    expect(nextEmi(loan, '2027-01-05')).toBe('2027-01-05');
    expect(nextEmi(loan, '2027-01-06')).toBe('2027-02-05');
    expect(endsOn(loan, '2026-12-08')).toBe('2027-10-05');
    expect(nextEmi({ ...loan, day: 20 }, '2026-12-08')).toBe('2026-12-20');
    expect(nextEmi(loan, '2030-01-01')).toBeNull();
    expect(endsOn(loan, '2030-01-01')).toBeNull();
  });

  it('crosses the year end', () => {
    expect(nextEmi(loan, '2026-12-20')).toBe('2027-01-05');
    expect(nextEmi({ ...loan, asOf: '2026-11-20', day: 25 }, '2026-12-26')).toBe('2027-01-25');
  });

  it('lists EMIs due in the window', () => {
    expect(loanRows([loan], '2026-12-08', '2027-01-07').map((r) => r.on)).toEqual(['2027-01-05']);
    expect(loanRows([loan], '2026-12-08', '2026-12-30')).toEqual([]);
    expect(loanRows([loan], '2026-12-08', '2027-01-07')[0]).toMatchObject({ tag: 'EMI', amountMinor: 20000, direction: 'out' });
  });
});

describe('card loans', () => {
  it('works out the EMI', () => {
    expect(emiFor(120_000, 0, 12)).toBe(10_000);
    expect(emiFor(100_000, 12, 12)).toBe(8885);
    expect(emiFor(0, 12, 12)).toBe(0);
  });

  it('blocks the limit with what is left to repay', () => {
    const on: Loan = { ...loan, cardId: 'c1', tenure: 10, principalMinor: 200_000, ratePct: 0, feeMinor: 5000 };
    expect(blockedOn([on], 'c1', '2026-12-08')).toBe(10 * 20000);
    expect(blockedOn([on], 'c1', '2027-03-10')).toBe(7 * 20000);
    expect(blockedOn([on], 'c2', '2026-12-08')).toBe(0);
    expect(monthlyOn([on], 'c1', '2026-12-08')).toBe(20000);
    expect(monthlyOn([on], 'c1', '2030-01-01')).toBe(0);
    expect(totalPayable(on)).toBe(10 * 20000 + 5000);
  });

  it('counts less than the EMIs when there is interest', () => {
    const on: Loan = { ...loan, emiMinor: emiFor(100_000, 12, 12), left: 12, cardId: 'c1', ratePct: 12 };
    const owed = blockedOn([on], 'c1', '2026-12-08');
    expect(owed).toBeGreaterThan(99_000);
    expect(owed).toBeLessThan(101_000);
  });
});

describe('a loan whose first EMI is set by the statement', () => {
  // Emirates NBD: booked 16 Nov 2026, AED 2,591 over 12 months at 0%, first EMI 27 Jan 2027, last 27 Dec 2027
  const enbd: Loan = { id: 'x', name: 'Trip', currency: 'AED', emiMinor: emiFor(259100, 0, 12), day: 27, left: 12, asOf: '2027-01-26', cardId: 'c', principalMinor: 259100, ratePct: 0, feeMinor: 5441, tenure: 12, firstOn: '2027-01-27' };
  it('matches the statement', () => {
    expect(enbd.emiMinor).toBe(21592);
    expect(nextEmi(enbd, '2026-12-08')).toBe('2027-01-27');
    expect(endsOn(enbd, '2026-12-08')).toBe('2027-12-27');
    expect(emisLeft(enbd, '2027-01-27')).toBe(12);
    expect(emisLeft(enbd, '2027-01-28')).toBe(11);
    expect(totalPayable(enbd)).toBe(264541);
    expect(blockedOn([enbd], 'c', '2026-12-08')).toBe(12 * 21592);
  });
});

describe('EMI reminders', () => {
  it('rings the evening before and on the day, for the next three EMIs', () => {
    const r = emiReminders([loan], '2026-12-08T10:00');
    expect(r.map((x) => x.at)).toEqual(['2027-01-04T19:00', '2027-01-05T09:00', '2027-02-04T19:00', '2027-02-05T09:00', '2027-03-04T19:00', '2027-03-05T09:00']);
    expect(r[1]!.text).toContain('Phone EMI');
  });
  it('skips ones already past and paid off loans', () => {
    expect(emiReminders([loan], '2027-01-05T10:00').map((x) => x.at)[0]).toBe('2027-02-04T19:00');
    expect(emiReminders([loan], '2030-01-01T10:00')).toEqual([]);
  });
});
