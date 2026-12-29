import { describe, expect, it } from 'vitest';
import { depositHeld, depositMaturity, depositProgress, investedByCurrency, nextSipDate, remindersFor, sipValue, stockValue, upcomingInvestments, type Deposit, type Sip, type Stock, activeDeposits, depositFinished } from './investments';

const fd: Deposit = { id: 'f1', bank: 'HDFC', kind: 'FD', type: 'NRE', currency: 'INR', amountMinor: 50_000_000, ratePct: 7.25, startOn: '2025-12-14', termMonths: 12, autoRenew: false, remindDays: 7 };
const rd: Deposit = { id: 'r1', bank: 'SBI', kind: 'RD', type: 'Local', currency: 'INR', amountMinor: 500_000, ratePct: 7, startOn: '2026-10-05', termMonths: 12, autoRenew: false, remindDays: 3 };
const sip: Sip = { id: 's1', name: 'Nifty 50 Index Fund', currency: 'INR', monthlyMinor: 1_000_000, day: 10, startOn: '2025-01-10', investedMinor: 20_000_000, valueMinor: 22_680_000 };
const stock: Stock = { id: 'k1', symbol: 'AAPL', market: 'US', units: 10, investedMinor: 198_000, priceMinor: 23_210 };

describe('investments', () => {
  it('works out deposits: maturity, what is held today, progress', () => {
    expect(depositMaturity(fd).maturesOn).toBe('2026-12-14');
    expect(depositMaturity(fd).tds.minor).toBe(0);
    expect(depositHeld(fd, '2026-12-06')).toBe(50_000_000);
    expect(depositHeld(rd, '2026-12-06')).toBe(1_500_000); // 3 instalments paid
    const p = depositProgress(fd, '2026-12-06');
    expect(p.daysLeft).toBe(8);
    expect(p.pct).toBeGreaterThan(95);
  });

  it('values SIPs and stocks', () => {
    expect(sipValue(sip)).toMatchObject({ value: 22_680_000, gain: 2_680_000 });
    const { valueMinor: _v, ...noValue } = sip;
    expect(sipValue(noValue).gain).toBe(0);
    expect(stockValue(stock).value).toEqual({ minor: 232_100, currency: 'USD' });
  });

  it('finds the next SIP date', () => {
    expect(nextSipDate(sip, '2026-12-06')).toBe('2026-12-10');
    expect(nextSipDate(sip, '2026-12-11')).toBe('2027-01-10');
    expect(nextSipDate({ ...sip, startOn: '2027-03-10' }, '2026-12-06')).toBe('2027-03-10');
  });

  it('totals invested money per currency', () => {
    expect(investedByCurrency([fd, rd], [sip], [stock], '2026-12-06')).toEqual({ INR: 50_000_000 + 1_500_000 + 22_680_000, USD: 232_100 });
  });

  it('plans reminders before and on maturity, and the day before a SIP', () => {
    const r = remindersFor([fd], [sip], '2026-12-06T12:00');
    expect(r.map((x) => [x.id, x.at])).toEqual([
      ['dep-f1-early', '2026-12-07T09:00'],
      ['sip-s1', '2026-12-09T19:00'],
      ['dep-f1-day', '2026-12-14T09:00'],
    ]);
    expect(r[0]!.title).toBe('FD matures in 7 days');
    expect(remindersFor([{ ...fd, autoRenew: true }], [], '2026-12-06T12:00')[0]!.title).toBe('FD renews in 7 days');
  });

  it('lists what is coming up for Home', () => {
    expect(upcomingInvestments([fd, rd], [sip], '2026-12-06').map((u) => [u.kind, u.meta])).toEqual([
      ['sip', 'In 4 days · 10 Dec 2026'],
      ['deposit', 'In 8 days · 14 Dec 2026'],
    ]);
  });
});

import { depositEnd, depositMaturity as maturityOf, splitMonths, termLabel, termYears } from './investments';
describe('terms in years, months and days', () => {
  const odd: Deposit = { ...fd, startOn: '2026-01-01', termMonths: 17, termDays: 10 };
  it('ends on the right day', () => {
    expect(depositEnd(odd)).toBe('2027-06-11');
    expect(maturityOf(odd).maturesOn).toBe('2027-06-11');
    expect(depositEnd(fd)).toBe('2026-12-14');
  });
  it('earns for the extra days too', () => {
    const plain = maturityOf({ ...odd, termDays: 0 });
    expect(maturityOf(odd).maturityValue.minor).toBeGreaterThan(plain.maturityValue.minor);
    expect(termYears(odd)).toBeCloseTo(17 / 12 + 10 / 365, 6);
  });
  it('ignores days on an RD', () => {
    expect(depositEnd({ ...rd, termDays: 9 })).toBe(depositEnd(rd));
  });
  it('words the term', () => {
    expect(splitMonths(17)).toEqual({ years: 1, months: 5 });
    expect(termLabel(odd)).toBe('1 year 5 months 10 days');
    expect(termLabel({ termMonths: 12 })).toBe('1 year');
    expect(termLabel({ termMonths: 0, termDays: 45 })).toBe('45 days');
  });
});

describe('finished deposits', () => {
  const fd: Deposit = { id: 'a', bank: 'Axis', kind: 'FD', type: 'Local', currency: 'INR', amountMinor: 100_000, ratePct: 7, startOn: '2025-12-28', termMonths: 12, autoRenew: false, remindDays: 7 };
  it('stop counting the day after they mature, unless they renew', () => {
    expect(investedByCurrency([fd], [], [], '2026-12-28')).toEqual({ INR: 100_000 });
    expect(depositFinished(fd, '2026-12-28')).toBe(false);
    expect(depositFinished(fd, '2026-12-29')).toBe(true);
    expect(investedByCurrency([fd], [], [], '2026-12-29')).toEqual({});
    expect(activeDeposits([fd, { ...fd, id: 'b', autoRenew: true }], '2026-12-29').map((d) => d.id)).toEqual(['b']);
  });
});

describe('deposits that renew', () => {
  it('rolls an auto-renewing FD into its current term, carrying the maturity value', async () => {
    const { depositNow } = await import('./investments');
    const renews = { ...fd, autoRenew: true };
    const now = depositNow(renews, '2027-03-01');
    expect(now.renewals).toBe(1);
    expect(now.term.startOn).toBe('2026-12-14');
    expect(now.term.amountMinor).toBe(depositMaturity(fd).maturityValue.minor);
    expect(depositProgress(renews, '2027-03-01')).toMatchObject({ maturesOn: '2027-12-14', renewals: 1 });
    expect(depositProgress(renews, '2029-01-01').maturesOn).toBe('2029-12-14');
  });

  it('leaves a deposit that does not renew on its one term', () => {
    expect(depositProgress(fd, '2027-03-01')).toMatchObject({ maturesOn: '2026-12-14', renewals: 0 });
    expect(depositProgress(fd, '2027-03-01').daysLeft).toBeLessThan(0);
  });
});
