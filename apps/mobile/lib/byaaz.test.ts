import { describe, expect, it } from 'vitest';
import { bookData, forecast, invoiceData, monthsApart, nextDues, statement, totals, upcoming, type ByaazLoan } from './byaaz';
import { reportHtml } from './report-html';

const loan = (over: Partial<ByaazLoan> = {}): ByaazLoan => ({ id: 'l1', person: 'Ramesh', currency: 'INR', principalMinor: 100_000_00, ratePct: 2, per: 'month', kind: 'simple', startOn: '2026-01-10', payments: [], ...over });

describe('byaaz', () => {
  it('counts months the way a lender does', () => {
    expect(monthsApart('2026-01-10', '2026-04-10')).toBe(3);
    expect(monthsApart('2026-01-10', '2026-04-25')).toBe(3.5);
    expect(monthsApart('2026-01-31', '2026-02-28')).toBe(1);
    expect(monthsApart('2026-04-10', '2026-01-10')).toBe(0);
  });

  it('charges simple interest: 1 lakh at 2% a month is 2,000 a month', () => {
    const s = statement(loan(), '2026-04-10');
    expect(s.interestDue).toBe(6_000_00);
    expect(s.totalDue).toBe(106_000_00);
    expect(s.perMonth).toBe(2_000_00);
    expect(statement(loan({ ratePct: 24, per: 'year' }), '2026-04-10').interestDue).toBe(6_000_00);
  });

  it('puts a payment on interest first, then principal, and charges less after', () => {
    const l = loan({ payments: [{ id: 'p1', on: '2026-03-10', minor: 24_000_00 }] });
    const s = statement(l, '2026-04-10');
    // two months: 4,000 interest. 24,000 paid: 4,000 interest, 20,000 principal. Then a month on 80,000: 1,600.
    expect(s.principalLeft).toBe(80_000_00);
    expect(s.interestPaid).toBe(4_000_00);
    expect(s.principalPaid).toBe(20_000_00);
    expect(s.interestDue).toBe(1_600_00);
    expect(s.rows.map((r) => r.what)).toEqual(['Loan given', 'Payment', 'Interest']);
  });

  it('keeps unpaid interest waiting when a payment is small', () => {
    const s = statement(loan({ payments: [{ id: 'p1', on: '2026-03-10', minor: 1_000_00 }] }), '2026-03-10');
    expect(s.interestDue).toBe(3_000_00);
    expect(s.principalLeft).toBe(100_000_00);
  });

  it('compounds monthly when asked', () => {
    const s = statement(loan({ kind: 'compound' }), '2026-03-10');
    expect(s.principalLeft).toBe(104_040_00);
    expect(s.interestDue).toBe(0);
    expect(s.interestCharged).toBe(4_040_00);
  });

  it('stops interest when closed, and flags overdue loans', () => {
    const closed = statement(loan({ closedOn: '2026-02-10' }), '2026-12-10');
    expect(closed.interestCharged).toBe(2_000_00);
    expect(closed.settled).toBe(true);
    expect(statement(loan({ dueOn: '2026-03-01' }), '2026-04-10').overdue).toBe(true);
    const paid = statement(loan({ payments: [{ id: 'p', on: '2026-02-10', minor: 102_000_00 }] }), '2026-06-10');
    expect(paid).toMatchObject({ settled: true, totalDue: 0, perMonth: 0 });
  });

  it('adds up the book per currency and leaves settled loans out of what is owed', () => {
    const list = [
      loan(),
      loan({ id: 'l2', person: 'Sita', principalMinor: 50_000_00, ratePct: 1.5 }),
      loan({ id: 'l3', person: 'ramesh', currency: 'AED', principalMinor: 5_000_00, ratePct: 12, per: 'year' }),
      loan({ id: 'l4', person: 'Old', closedOn: '2026-02-10', payments: [{ id: 'p', on: '2026-02-10', minor: 102_000_00 }] }),
    ];
    const [aed, inr] = totals(list, '2026-04-10');
    expect(aed).toMatchObject({ currency: 'AED', loans: 1, lentOut: 5_000_00, interestDue: 150_00 });
    expect(inr).toMatchObject({ loans: 2, people: 2, lentOut: 150_000_00, interestDue: 8_250_00, perMonth: 2_750_00, interestEarned: 2_000_00 });
  });

  it('makes an invoice and a book report in the Tijori design', () => {
    const l = loan({ phone: '98100', dueOn: '2026-12-31', note: 'Shop stock', payments: [{ id: 'p1', on: '2026-03-10', minor: 24_000_00, note: 'UPI' }] });
    const inv = invoiceData(l, { today: '2026-04-10', now: '2026-04-10T10:00', lender: 'Raghav', number: 'BYZ-0001' });
    const html = reportHtml(inv);
    expect(html).toContain('Loan invoice');
    expect(html).toContain('BYZ-0001');
    expect(html).toContain('Rs 81,600');
    expect(html).toContain('Payment: UPI');
    expect(inv.blocks.map((b) => b.title)).toEqual(['Amount to pay (INR)', 'Loan terms', 'Account so far', 'Next interest dates (monthly)', 'If paid later']);
    const book = bookData([l, loan({ id: 'l2', person: 'Sita' })], { today: '2026-04-10', now: '2026-04-10T10:00', lender: 'Raghav' });
    expect(book.blocks.map((b) => b.title)).toEqual(['Summary (INR)', 'Who owes how much (INR)', 'Loans (INR)', 'Upcoming interest (INR)', 'Money received (INR)']);
    expect(reportHtml(book)).toContain('Who owes how much');
  });
});

describe('byaaz upcoming', () => {
  it('lists the next monthly dates with the interest each brings', () => {
    const l = loan({ startOn: '2026-07-11' });
    const next = upcoming(l, '2026-12-11');
    expect(next.map((d) => d.on)).toEqual(['2026-12-11', '2027-01-11', '2027-02-11', '2027-03-11', '2027-04-11', '2027-05-11']);
    expect(next[1]).toMatchObject({ interestMinor: 2_000_00, dueMinor: 12_000_00 });
    // four earlier months went unpaid: they show as late on the next date
    expect(next[0]).toMatchObject({ first: true, interestMinor: 2_000_00, dueMinor: 10_000_00, lateMinor: 8_000_00 });
  });

  it('uses the stated cycle: yearly interest falls once a year', () => {
    const l = loan({ startOn: '2026-01-10', ratePct: 24, per: 'year' });
    const next = upcoming(l, '2026-03-01');
    expect(next.map((d) => d.on)).toEqual(['2027-01-10', '2028-01-10', '2029-01-10']);
    expect(next[0]).toMatchObject({ interestMinor: 24_000_00, lateMinor: 0 });
    expect(next[1]!.interestMinor).toBe(24_000_00);
    expect(upcoming({ ...l, collect: 'month' }, '2026-03-01')[0]!.on).toBe('2026-03-10');
  });

  it('counts payments made so far and stops at the pay back date or once settled', () => {
    const l = loan({ startOn: '2026-10-11', dueOn: '2027-01-20', payments: [{ id: 'p', on: '2026-11-11', minor: 52_000_00 }] });
    const next = upcoming(l, '2026-12-01');
    expect(next.map((d) => d.on)).toEqual(['2026-12-11', '2027-01-11']);
    expect(next[0]!.dueMinor).toBe(1_000_00);
    expect(upcoming(loan({ closedOn: '2026-02-01' }), '2026-12-11')).toEqual([]);
  });

  it('puts the next date of every loan in order and forecasts the year', () => {
    const a = loan({ id: 'a', startOn: '2026-11-20' });
    const b = loan({ id: 'b', person: 'Sita', startOn: '2026-11-15', principalMinor: 50_000_00 });
    expect(nextDues([a, b], '2026-12-11').map((d) => d.loanId)).toEqual(['b', 'a']);
    const [f] = forecast([a, b], '2026-12-11', 3);
    expect(f!.byMonth.map((m) => m.ym)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(f!.byMonth[1]!.minor).toBe(3_000_00);
  });

  it('marks payment rows so they can be changed', () => {
    const s = statement(loan({ payments: [{ id: 'p9', on: '2026-02-10', minor: 100 }] }), '2026-03-10');
    expect(s.rows.find((r) => r.what === 'Payment')?.paymentId).toBe('p9');
  });
});
