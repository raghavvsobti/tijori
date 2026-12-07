import { describe, expect, it } from 'vitest';
import {
  coverLabel,
  datesIn,
  dueText,
  guessCount,
  insuranceReminders,
  isActive,
  nextPremiumDate,
  parsePolicyText,
  premiumsPerYear,
  totalsByCurrency,
  upcomingPremiums,
  yearlyPremium,
  type Policy,
} from './insurance';

const pol = (over: Partial<Policy> = {}): Policy => ({
  id: 'p1',
  name: 'Family health',
  type: 'Health',
  currency: 'INR',
  coverMinor: 10_00_000_00,
  premiumMinor: 25_000_00,
  frequency: 'yearly',
  startOn: '2024-04-01',
  docs: [],
  remind: true,
  ...over,
});

describe('premiums', () => {
  it('counts premiums a year per frequency', () => {
    expect(premiumsPerYear('monthly')).toBe(12);
    expect(premiumsPerYear('quarterly')).toBe(4);
    expect(premiumsPerYear('half-yearly')).toBe(2);
    expect(premiumsPerYear('yearly')).toBe(1);
    expect(yearlyPremium(pol({ premiumMinor: 2_000_00, frequency: 'monthly' }))).toBe(24_000_00);
    expect(yearlyPremium(pol({ premiumMinor: -5 }))).toBe(0);
  });

  it('steps from the start date to the next due on or after today', () => {
    expect(nextPremiumDate(pol(), '2026-12-07')).toBe('2027-04-01');
    expect(nextPremiumDate(pol(), '2027-04-01')).toBe('2027-04-01');
    expect(nextPremiumDate(pol({ frequency: 'quarterly' }), '2026-12-07')).toBe('2027-01-01');
    expect(nextPremiumDate(pol({ frequency: 'monthly', startOn: '2026-01-31' }), '2026-12-07')).toBe('2026-12-31');
    expect(nextPremiumDate(pol({ frequency: 'monthly', startOn: '2026-01-31' }), '2027-02-01')).toBe('2027-02-28');
  });

  it('prefers the known next due date, even a future one', () => {
    expect(nextPremiumDate(pol({ nextDueOn: '2027-06-15' }), '2026-12-07')).toBe('2027-06-15');
    expect(nextPremiumDate(pol({ nextDueOn: '2025-06-15', frequency: 'half-yearly' }), '2026-12-07')).toBe('2026-12-15');
  });

  it('has no next date without a premium, an anchor, or after the end', () => {
    expect(nextPremiumDate(pol({ premiumMinor: 0 }), '2026-12-07')).toBeNull();
    expect(nextPremiumDate(pol({ startOn: undefined as unknown as string }), '2026-12-07')).toBeNull();
    expect(nextPremiumDate(pol({ endOn: '2027-03-31' }), '2026-12-07')).toBeNull();
    expect(nextPremiumDate(pol({ endOn: '2027-04-01' }), '2026-12-07')).toBe('2027-04-01');
  });

  it('knows when a policy has ended', () => {
    expect(isActive(pol(), '2026-12-07')).toBe(true);
    expect(isActive(pol({ endOn: '2026-12-07' }), '2026-12-07')).toBe(true);
    expect(isActive(pol({ endOn: '2026-12-06' }), '2026-12-07')).toBe(false);
  });
});

describe('totals and text', () => {
  it('sums cover and yearly premiums per currency, skipping ended policies', () => {
    const list = [
      pol(),
      pol({ id: 'p2', premiumMinor: 1_000_00, frequency: 'monthly', coverMinor: 1_00_00_000_00, startOn: '2025-01-10', type: 'Term' }),
      pol({ id: 'p3', currency: 'AED', coverMinor: 50_000_00, premiumMinor: 1_200_00, startOn: '2026-02-01' }),
      pol({ id: 'old', endOn: '2025-01-01' }),
    ];
    const t = totalsByCurrency(list, '2026-12-07');
    const inr = t.find((x) => x.currency === 'INR')!;
    expect(inr.count).toBe(2);
    expect(inr.coverMinor).toBe(10_00_000_00 + 1_00_00_000_00);
    expect(inr.yearlyPremiumMinor).toBe(25_000_00 + 12_000_00);
    expect(inr.nextDue).toEqual({ on: '2026-12-10', policyId: 'p2', minor: 1_000_00 });
    const aed = t.find((x) => x.currency === 'AED')!;
    expect(aed.nextDue?.on).toBe('2027-02-01');
  });

  it('writes a short due line', () => {
    expect(dueText(pol(), '2027-04-01')).toBe('Due today');
    expect(dueText(pol(), '2027-03-31')).toBe('Due in 1 day');
    expect(dueText(pol(), '2027-03-10')).toBe('Due in 22 days');
    expect(dueText(pol(), '2026-12-07')).toBe('Due 1 Apr 2027');
    expect(dueText(pol({ endOn: '2026-01-05' }), '2026-12-07')).toBe('Ended 5 Jan 2026');
    expect(dueText(pol({ premiumMinor: 0 }), '2026-12-07')).toBe('Paid up');
    expect(dueText(pol({ startOn: undefined as unknown as string }), '2026-12-07')).toBe('Add the next due date');
  });

  it('names the cover by policy type', () => {
    expect(coverLabel('Term')).toBe('Sum assured');
    expect(coverLabel('Life')).toBe('Sum assured');
    expect(coverLabel('Car')).toBe('IDV');
    expect(coverLabel('Health')).toBe('Cover');
  });
});

describe('reminders and upcoming', () => {
  it('reminds 30 days before, on the day and before the end, only in the future', () => {
    const r = insuranceReminders([pol({ endOn: '2030-03-31' }), pol({ id: 'off', remind: false })], '2027-02-20T10:00');
    expect(r.map((x) => [x.id, x.at])).toEqual([
      ['ins-p1-early', '2027-03-02T09:00'],
      ['ins-p1-day', '2027-04-01T09:00'],
      ['ins-p1-end', '2030-03-01T09:00'],
    ]);
    expect(r[0]!.text).toContain('INR 25,000');
    const late = insuranceReminders([pol()], '2027-03-15');
    expect(late.map((x) => x.id)).toEqual(['ins-p1-day']);
  });

  it('skips ended policies', () => {
    expect(insuranceReminders([pol({ endOn: '2026-01-01' })], '2026-12-07T08:00')).toEqual([]);
  });

  it('lists premiums due within the window, soonest first', () => {
    const list = [pol(), pol({ id: 'm', name: 'Car', frequency: 'monthly', premiumMinor: 900_00, startOn: '2026-01-20' }), pol({ id: 'z', premiumMinor: 0 })];
    const u = upcomingPremiums(list, '2026-12-07');
    expect(u).toEqual([{ id: 'm', on: '2026-12-20', kind: 'insurance', title: 'Premium · Car', meta: 'In 13 days · 2026-12-20', amount: { minor: 900_00, currency: 'INR' } }]);
    expect(upcomingPremiums(list, '2027-04-01').map((x) => [x.id, x.meta])).toEqual([
      ['p1', 'Today'],
      ['m', 'In 19 days · 2027-04-20'],
    ]);
    expect(upcomingPremiums([pol({ endOn: '2020-01-01' })], '2026-12-07')).toEqual([]);
  });
});

describe('reading a policy document', () => {
  it('reads dates in common formats, day first', () => {
    expect(datesIn('From 01/04/2026 to 31-03-2027')).toEqual(['2026-04-01', '2027-03-31']);
    expect(datesIn('Issued 5 Sept 2025 and 2026-01-09, due Mar 3, 2027')).toEqual(['2025-09-05', '2026-01-09', '2027-03-03']);
    expect(datesIn('12-Jan-2027')).toEqual(['2027-01-12']);
    expect(datesIn('31/02/2026 and 7 Foo 2026')).toEqual([]);
  });

  it('fills an Indian health policy schedule', () => {
    const text = `Star Health and Allied Insurance Co. Ltd.
Policy Schedule - Family Health Optima
Policy No: P/211111/01/2026/004321
Period of Insurance: From 01/04/2026 to 31/03/2027
Sum Insured : Rs. 10,00,000
Total Premium (incl. GST) : ₹ 24,780.00
Nominee Name: Priya Sharma
Relationship: Spouse`;
    const g = parsePolicyText(text);
    expect(g).toEqual({
      insurer: 'Star Health',
      policyNo: 'P/211111/01/2026/004321',
      coverMinor: 10_00_000_00,
      premiumMinor: 24_780_00,
      startOn: '2026-04-01',
      endOn: '2027-03-31',
      nominee: 'Priya Sharma',
      type: 'Health',
      currency: 'INR',
    });
    expect(guessCount(g)).toBe(9);
  });

  it('fills a term plan with mode and due date', () => {
    const text = `HDFC Life Click 2 Protect Life - Term Plan
Policy Number 21345678
Sum Assured  Rs 1,00,00,000
Modal Premium: Rs 1,450
Premium Payment Mode: Monthly
Risk Commencement Date: 15-Jan-2025
Next Premium Due Date: 15/12/2026
Date of Maturity: 15 Jan 2065`;
    const g = parsePolicyText(text);
    expect(g.insurer).toBe('HDFC Life');
    expect(g.policyNo).toBe('21345678');
    expect(g.coverMinor).toBe(1_00_00_000_00);
    expect(g.premiumMinor).toBe(1_450_00);
    expect(g.frequency).toBe('monthly');
    expect(g.startOn).toBe('2025-01-15');
    expect(g.nextDueOn).toBe('2026-12-15');
    expect(g.endOn).toBe('2065-01-15');
    expect(g.type).toBe('Term');
  });

  it('fills a UAE motor policy and an unknown insurer from its name line', () => {
    const g = parsePolicyText(`Gulf Star Insurance Company PJSC
Motor Insurance Certificate
Policy # MOT-998877
Vehicle Registration No 12345
Insured Declared Value: AED 65,000
Gross Premium AED 2,310.50
Effective date: 2026-03-10
Expiry date: 2027-03-09`);
    expect(g.insurer).toBe('Gulf Star Insurance Company');
    expect(g.policyNo).toBe('MOT-998877');
    expect(g.coverMinor).toBe(65_000_00);
    expect(g.premiumMinor).toBe(2_310_50);
    expect(g.startOn).toBe('2026-03-10');
    expect(g.endOn).toBe('2027-03-09');
    expect(g.type).toBe('Car');
    expect(g.currency).toBe('AED');
  });

  it('returns nothing for unrelated text', () => {
    expect(parsePolicyText('Hello world\nNothing here')).toEqual({});
    expect(guessCount({})).toBe(0);
  });
});
