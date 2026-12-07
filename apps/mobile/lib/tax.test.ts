import { describe, expect, it } from 'vitest';
import { money, NEW_REGIME, type Account, type Entry } from '@tijori/core';
import { depositMaturity, type Deposit } from './investments';
import {
  accruedInterest,
  filingDue,
  fyLabel,
  fyOf,
  fyRange,
  guessClass,
  hasSlabs,
  interestInFy,
  isInterestEntry,
  nriTax,
  shiftFy,
  taxYear,
  withAccount,
  withYear,
  zoneBarPos,
  zoneOf,
  type TaxSettings,
} from './tax';

const rs = (n: number) => n * 100;
const L = rs(1_00_000);
const fd = (o: Partial<Deposit> = {}): Deposit => ({ id: 'd1', bank: 'HDFC', kind: 'FD', type: 'NRO', currency: 'INR', amountMinor: 10 * L, ratePct: 7.2, startOn: '2026-04-01', termMonths: 12, autoRenew: false, remindDays: 7, ...o });
const acct = (id: string, institution: string): Account => ({ id, profileId: 'p', currency: 'INR', kind: 'bank', institution, smsSenders: [] });
const income = (id: string, accountId: string, minor: number, at: string, o: Partial<Entry> = {}): Entry => ({ id, accountId, kind: 'income', money: money(minor, 'INR'), occurredAt: at, source: 'sms', ...o });

describe('financial year', () => {
  it('runs 1 Apr to 31 Mar', () => {
    expect(fyOf('2026-04-01')).toBe('2026-27');
    expect(fyOf('2027-03-31')).toBe('2026-27');
    expect(fyOf('2026-03-31')).toBe('2025-26');
    expect(fyOf('1999-12-01')).toBe('1999-00');
    expect(fyRange('2026-27')).toEqual({ start: '2026-04-01', end: '2027-03-31' });
  });
  it('labels, shifts and gives the filing date', () => {
    expect(fyLabel('2026-27')).toBe('FY 2026–27');
    expect(shiftFy('2026-27', -1)).toBe('2025-26');
    expect(shiftFy('2026-27', 1)).toBe('2027-28');
    expect(filingDue('2026-27')).toEqual({ on: '2027-07-31', label: '31 Jul 2027' });
  });
});

describe('NRI tax, new regime', () => {
  it('core slabs match the verified FY 2026-27 slabs', () => {
    expect(NEW_REGIME['2026-27']!.slabs.map((s) => [s.upTo / L, s.ratePct])).toEqual([
      [4, 0],
      [8, 5],
      [12, 10],
      [16, 15],
      [20, 20],
      [24, 25],
      [Infinity, 30],
    ]);
    expect(NEW_REGIME['2026-27']!.cessPct).toBe(4);
  });
  it.each([
    [0, 0],
    [4_00_000, 0],
    [6_50_000, 13_000],
    [12_00_000, 62_400], // no 87A rebate for an NRI
    [25_00_000, 3_43_200],
  ])('Rs %i owes Rs %i with cess', (income, tax) => {
    expect(nriTax(rs(income), '2026-27').total).toBe(rs(tax));
  });
  it('uses the same slabs for FY 2025-26 and refuses an unknown year', () => {
    expect(nriTax(rs(6_50_000), '2025-26').total).toBe(rs(13_000));
    expect(hasSlabs('2025-26')).toBe(true);
    expect(hasSlabs('2030-31')).toBe(false);
    expect(() => nriTax(1, '2030-31')).toThrow(RangeError);
  });
  it('treats negative income as none', () => {
    expect(nriTax(-5, '2026-27').total).toBe(0);
  });
});

describe('zones', () => {
  it('places income in its zone', () => {
    expect(zoneOf(rs(2_00_000))).toEqual({ zone: 'green', rate: '0%', range: 'Up to ₹4 L' });
    expect(zoneOf(rs(4_00_001)).zone).toBe('yellow');
    expect(zoneOf(rs(9_00_000)).rate).toBe('10%');
    expect(zoneOf(rs(30_00_000))).toMatchObject({ zone: 'red', rate: '15–30%' });
  });
  it('maps income onto a 0 to 16 L bar', () => {
    expect(zoneBarPos(0)).toBe(0);
    expect(zoneBarPos(4 * L)).toBe(0.25);
    expect(zoneBarPos(50 * L)).toBe(1);
  });
});

describe('interest accrual', () => {
  it('gives the whole interest to the year a one-year FD sits in', () => {
    const d = fd();
    expect(interestInFy(d, '2026-27')).toBe(depositMaturity(d).interest.minor);
    expect(interestInFy(d, '2027-28')).toBe(0);
    expect(interestInFy(d, '2025-26')).toBe(0);
  });
  it('splits an FD across years without losing a paisa', () => {
    const d = fd({ startOn: '2025-10-15', termMonths: 24 });
    const parts = ['2025-26', '2026-27', '2027-28'].map((y) => interestInFy(d, y));
    expect(parts.every((x) => x > 0)).toBe(true);
    expect(Math.abs(parts.reduce((a, b) => a + b, 0) - depositMaturity(d).interest.minor)).toBeLessThanOrEqual(1);
    expect(parts[1]).toBeGreaterThan(parts[0]!); // compounding: later years earn more
  });
  it('splits an RD the same way', () => {
    const d = fd({ kind: 'RD', amountMinor: rs(10_000), startOn: '2026-01-10', termMonths: 12 });
    const total = interestInFy(d, '2025-26') + interestInFy(d, '2026-27');
    expect(Math.abs(total - depositMaturity(d).interest.minor)).toBeLessThanOrEqual(2);
    expect(accruedInterest(d, '2026-01-10')).toBe(0);
  });
  it('keeps earning after maturity only when it auto-renews', () => {
    expect(interestInFy(fd({ startOn: '2025-04-01' }), '2026-27')).toBe(0);
    expect(interestInFy(fd({ startOn: '2025-04-01', autoRenew: true }), '2026-27')).toBeGreaterThan(rs(70_000));
  });
});

describe('classification', () => {
  it('guesses NRE from the account name', () => {
    expect(guessClass('HDFC NRE savings')).toBe('NRE');
    expect(guessClass('SBI FCNR')).toBe('NRE');
    expect(guessClass('ICICI NRO')).toBe('NRO');
    expect(guessClass('Kotak')).toBe('NRO');
    expect(guessClass('Generel')).toBe('NRO');
  });
  it('spots interest credits', () => {
    expect(isInterestEntry(income('e', 'a', 100, '2026-06-30T10:00', { merchant: 'INT.PD:01-04 to 30-06' }), [])).toBe(true);
    expect(isInterestEntry(income('e', 'a', 100, '2026-06-30T10:00', { note: 'Int Cr' }), [])).toBe(true);
    expect(isInterestEntry(income('e', 'a', 100, '2026-06-30T10:00', { categoryId: 'c1' }), [{ id: 'c1', name: 'Bank interest', kind: 'income' }])).toBe(true);
    expect(isInterestEntry(income('e', 'a', 100, '2026-06-30T10:00', { merchant: 'Salary' }), [])).toBe(false);
    expect(isInterestEntry(income('e', 'a', 100, '2026-06-30T10:00', { merchant: 'Interior works' }), [])).toBe(false);
    expect(isInterestEntry({ ...income('e', 'a', 100, '2026-06-30T10:00', { merchant: 'interest' }), money: money(100, 'AED') }, [])).toBe(false);
    expect(isInterestEntry({ ...income('e', 'a', 100, '2026-06-30T10:00', { merchant: 'interest' }), kind: 'expense' }, [])).toBe(false);
  });
});

describe('taxYear', () => {
  const accounts = [acct('nro', 'ICICI NRO'), acct('nre', 'HDFC NRE')];
  const entries = [
    income('s1', 'nro', rs(5_000), '2026-06-30T09:00', { merchant: 'INT.PD' }),
    income('s2', 'nre', rs(3_000), '2026-06-30T09:00', { merchant: 'INT.PD' }),
    income('s3', 'nro', rs(9_999), '2026-03-31T23:00', { merchant: 'interest' }), // last FY
    income('s4', 'nro', rs(50_000), '2026-07-01T09:00', { merchant: 'Rent' }),
  ];
  const deposits = [fd(), fd({ id: 'd2', type: 'NRE', amountMinor: 20 * L }), fd({ id: 'd3', currency: 'AED', amountMinor: 100_000 })];
  const base = { fy: '2026-27', deposits, entries, accounts, categories: [] };

  it('adds up taxable INR income, leaves NRE out and estimates TDS', () => {
    const y = taxYear({ ...base, settings: {} });
    const nroFd = depositMaturity(deposits[0]!).interest.minor;
    expect(y.deposits).toHaveLength(2);
    expect(y.sources.map((s) => s.id)).toEqual(['nroFd', 'savings', 'nreFd']);
    expect(y.sources[0]!.amount).toBe(nroFd);
    expect(y.sources[1]!.amount).toBe(rs(5_000));
    expect(y.sources[2]!.amount).toBe(depositMaturity(deposits[1]!).interest.minor + rs(3_000));
    expect(y.taxable).toBe(nroFd + rs(5_000));
    expect(y.tax).toBe(0);
    expect(y.zone.zone).toBe('green');
    expect(y.toNil).toBe(4 * L - y.taxable);
    expect(y.tdsSources).toBe(Math.round(nroFd * 0.312) + Math.round(rs(5_000) * 0.312));
    expect(y.balance).toBe(y.tdsSources); // all of it comes back
    expect(y.due.label).toBe('31 Jul 2027');
  });

  it('uses typed TDS, other income and the AIS figure', () => {
    let s: TaxSettings = withYear({}, '2026-27', { otherMinor: 6 * L, otherTdsMinor: rs(10_000), tds: { nroFd: rs(20_000) } });
    const y = taxYear({ ...base, settings: s });
    expect(y.sources.map((x) => x.id)).toContain('other');
    expect(y.sources[0]!.tds).toBe(rs(20_000));
    expect(y.sources[0]!.tdsTyped).toBe(true);
    expect(y.taxable).toBeGreaterThan(6 * L);
    expect(y.zone.zone).toBe('yellow');
    expect(y.tax).toBe(nriTax(y.taxable, '2026-27').total);
    expect(y.toNil).toBe(0);
    expect(y.ais.typed).toBe(false);

    s = withYear(s, '2026-27', { aisTdsMinor: y.tdsSources });
    expect(taxYear({ ...base, settings: s }).ais).toEqual({ typed: true, diff: 0, matches: true });
    s = withYear(s, '2026-27', { aisTdsMinor: y.tdsSources - rs(500) });
    const z = taxYear({ ...base, settings: s });
    expect(z.ais).toEqual({ typed: true, diff: -rs(500), matches: false });
    expect(z.tdsUsed).toBe(y.tdsSources - rs(500));
    expect(z.balance).toBe(z.tdsUsed - z.tax);

    s = withYear(s, '2026-27', { aisTdsMinor: undefined, tds: { nroFd: undefined } });
    expect(s.years!['2026-27']).toEqual({ otherMinor: 6 * L, otherTdsMinor: rs(10_000), tds: {} });
  });

  it('follows an account marked by hand', () => {
    const y = taxYear({ ...base, settings: withAccount({}, 'nre', 'NRO') });
    expect(y.sources[1]!.amount).toBe(rs(8_000));
  });

  it('shows tax still to pay when TDS falls short', () => {
    const y = taxYear({ ...base, deposits: [], entries: [], settings: withYear({}, '2026-27', { otherMinor: 20 * L }) });
    expect(y.zone.zone).toBe('red');
    expect(y.balance).toBe(-y.tax);
  });

  it('works for last year', () => {
    const y = taxYear({ ...base, fy: '2025-26', settings: {} });
    expect(y.sources[1]!.amount).toBe(rs(9_999));
    expect(y.sources[0]!.amount).toBe(0);
  });
});
