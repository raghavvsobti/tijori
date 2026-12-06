import { describe, expect, it } from 'vitest';
import { money } from '../money/money';
import { rdMaturity, fdMaturity, daysToMaturity } from './fd';
import { holdingValue, buyPrice, xirr } from './invest';
import { nextDue, reminderDate } from './bills';
import { outstanding, isOverdue } from './iou';
import { netWorth } from './networth';

describe('fixed deposits', () => {
  const nre = { principal: money(50_000_000, 'INR'), ratePct: 7.25, compoundingPerYear: 4, startOn: '2025-12-14', termMonths: 12, type: 'NRE' as const };

  it('compounds quarterly: Rs 5,00,000 at 7.25% for 12 months matures at Rs 5,37,248', () => {
    const m = fdMaturity(nre);
    expect(Math.round(m.maturityValue.minor / 100)).toBe(537_248);
    expect(m.maturesOn).toBe('2026-12-14');
  });

  it('withholds no TDS on NRE and 31.2% on NRO interest', () => {
    expect(fdMaturity(nre).tds.minor).toBe(0);
    const nro = fdMaturity({ ...nre, type: 'NRO' });
    expect(nro.tds.minor).toBe(Math.round(nro.interest.minor * 0.312));
    expect(nro.netReturn.minor).toBe(nro.interest.minor - nro.tds.minor);
  });

  it('counts days to maturity from today (17 days on 27 Nov 2026)', () => {
    expect(daysToMaturity(nre, '2026-11-27')).toBe(17);
  });
});

describe('holdings', () => {
  it('derives the buy price from shares and invested amount (25 shares, Rs 37,500 → Rs 1,500.00)', () => {
    expect(buyPrice(25, money(3_750_000, 'INR'))).toEqual(money(150_000, 'INR'));
  });

  it('values a holding at the latest price and reports the gain', () => {
    const v = holdingValue({ units: 50, invested: money(8_250_000, 'INR') }, money(180_840, 'INR'));
    expect(v.value).toEqual(money(9_042_000, 'INR'));
    expect(v.gain).toEqual(money(792_000, 'INR'));
    expect(v.gainPct).toBeCloseTo(9.6, 1);
  });

  it('values fractional fund units to the paisa', () => {
    expect(holdingValue({ units: 1234.567, invested: money(10_000_000, 'INR') }, money(9_123, 'INR')).value).toEqual(money(11_262_955, 'INR'));
  });
});

describe('xirr', () => {
  it('returns 10% for a one-year doubling-free 10% gain', () => {
    expect(xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-01', amount: 1100 }])).toBeCloseTo(0.1, 4);
  });

  it('handles a monthly SIP', () => {
    const flows = Array.from({ length: 12 }, (_, i) => ({ date: `2025-${String(i + 1).padStart(2, '0')}-05`, amount: -10_000 }));
    flows.push({ date: '2026-01-05', amount: 128_000 });
    const r = xirr(flows);
    expect(r).toBeGreaterThan(0.12);
    expect(r).toBeLessThan(0.16);
  });

  it('rejects flows that are all one sign', () => {
    expect(() => xirr([{ date: '2025-01-01', amount: -1 }, { date: '2025-02-01', amount: -1 }])).toThrow(RangeError);
  });

  it('falls back to bisection when Newton leaves the valid range (deep loss)', () => {
    // Rs 1,000 becomes Rs 100 in half a year: (1 + r)^0.5 = 0.1, so r = -0.99.
    expect(xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-07-02', amount: 100 }])).toBeCloseTo(-0.99, 3);
  });
});

describe('bills', () => {
  const dewa = { dueDay: 18, remindDaysBefore: 3 };

  it('finds the next due date this month or next', () => {
    expect(nextDue(dewa, '2026-11-27')).toBe('2026-12-18');
    expect(nextDue(dewa, '2026-12-10')).toBe('2026-12-18');
    expect(nextDue(dewa, '2026-12-18')).toBe('2026-12-18');
  });

  it('clamps day 31 to the end of a short month', () => {
    expect(nextDue({ dueDay: 31, remindDaysBefore: 1 }, '2026-11-02')).toBe('2026-11-30');
    expect(nextDue({ dueDay: 31, remindDaysBefore: 1 }, '2027-02-01')).toBe('2027-02-28');
  });

  it('rolls a December bill past its due day into January of the next year', () => {
    expect(nextDue({ dueDay: 5, remindDaysBefore: 2 }, '2026-12-20')).toBe('2027-01-05');
  });

  it('schedules the reminder N days before the due date', () => {
    expect(reminderDate(dewa, '2026-11-27')).toBe('2026-12-15');
  });
});

describe('Give & Take (IOU)', () => {
  const rahul = { money: money(120_000, 'AED'), payments: [money(35_000, 'AED')], dueOn: '2026-11-15' };

  it('reduces the outstanding amount by partial payments', () => {
    expect(outstanding(rahul)).toEqual(money(85_000, 'AED'));
  });

  it('is overdue after the due date while money is outstanding', () => {
    expect(isOverdue(rahul, '2026-11-27')).toBe(true);
    expect(isOverdue({ ...rahul, payments: [money(120_000, 'AED')] }, '2026-11-27')).toBe(false);
    expect(isOverdue({ money: money(1, 'AED'), payments: [] }, '2026-11-27')).toBe(false);
  });
});

describe('netWorth (per currency, never summed across)', () => {
  it('adds bank, cash, deposits and holdings and subtracts card dues', () => {
    const r = netWorth('INR', {
      bankAndCash: [money(8_430_000, 'INR')],
      deposits: [money(150_000_000, 'INR')],
      holdings: [money(59_675_000, 'INR'), money(18_946_200, 'INR')],
      cardDues: [],
    });
    expect(r.total).toEqual(money(237_051_200, 'INR'));
  });

  it('refuses a value in another currency', () => {
    expect(() => netWorth('AED', { bankAndCash: [money(1, 'USD')], deposits: [], holdings: [], cardDues: [] })).toThrow();
  });
});

describe('rdMaturity', () => {
  it('compounds each instalment quarterly for the months it stays in', () => {
    // Rs 5,000 a month for 12 months at 7%: about Rs 62,330 at maturity (bank RD calculators agree within a rupee)
    const m = rdMaturity({ monthly: money(500_000, 'INR'), ratePct: 7, startOn: '2026-01-05', termMonths: 12, type: 'Local' });
    expect(Math.abs(m.maturityValue.minor - 6_233_000)).toBeLessThan(10_000);
    expect(m.maturesOn).toBe('2027-01-05');
    expect(m.interest.minor).toBe(m.maturityValue.minor - 6_000_000);
    expect(m.tds.minor).toBe(Math.round(m.interest.minor * 0.1));
  });

  it('charges no TDS on NRE', () => {
    expect(rdMaturity({ monthly: money(100_000, 'INR'), ratePct: 6, startOn: '2026-01-01', termMonths: 6, type: 'NRE' }).tds.minor).toBe(0);
  });
});
