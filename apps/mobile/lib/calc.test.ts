import { describe, expect, it } from 'vitest';
import { cagrFromHistory, calculate, finalOf, periodLabel, sipBacktest, solveFor } from './calc';

describe('calculate', () => {
  it('grows a lumpsum at the yearly rate', () => {
    const r = calculate({ mode: 'lumpsum', amount: 100_000, ratePct: 12, years: 3 });
    expect(r.value).toBeCloseTo(140_492.8, 1);
    expect(r.cagrPct).toBeCloseTo(12, 6);
    expect(r.schedule.map((s) => s.year)).toEqual([1, 2, 3]);
  });
  it('runs a SIP with money in at the start of each month', () => {
    const r = calculate({ mode: 'sip', amount: 5000, ratePct: 12, years: 1 });
    expect(r.invested).toBe(60_000);
    const i = Math.pow(1.12, 1 / 12) - 1;
    const want = 5000 * ((Math.pow(1 + i, 12) - 1) / i) * (1 + i);
    expect(r.value).toBeCloseTo(want, 1);
    expect(r.cagrPct).toBeCloseTo(12, 1);
  });
  it('steps a SIP up each year', () => {
    const r = calculate({ mode: 'sip', amount: 1000, ratePct: 0, years: 2, stepUpPct: 10 });
    expect(r.invested).toBe(12_000 + 13_200);
    expect(r.value).toBe(25_200);
  });
  it('compounds an FD quarterly, or pays the interest out', () => {
    const re = calculate({ mode: 'fd', amount: 100_000, ratePct: 7, years: 1, compounding: 4 });
    expect(re.value).toBeCloseTo(100_000 * Math.pow(1.0175, 4), 1);
    const po = calculate({ mode: 'fd', amount: 100_000, ratePct: 7, years: 2, interest: 'payout', payoutFreq: 12 });
    expect(po.value).toBe(100_000);
    expect(po.payoutEach).toBeCloseTo(583.33, 2);
    expect(po.paidOut).toBeCloseTo(14_000, 1);
    expect(po.gain).toBeCloseTo(14_000, 1);
    expect(po.schedule.find((x) => x.year === 1)!.paidOut).toBeCloseTo(7000, 1);
  });
  it('matches the bank RD formula', () => {
    const r = calculate({ mode: 'rd', amount: 1000, ratePct: 7, years: 1, compounding: 4 });
    let want = 0;
    for (let k = 1; k <= 12; k++) want += 1000 * Math.pow(1 + 0.07 / 4, (4 * (12 - k + 1)) / 12);
    expect(r.value).toBeCloseTo(want, 1);
    expect(r.invested).toBe(12_000);
  });
  it('shows the value in today’s money', () => {
    const r = calculate({ mode: 'lumpsum', amount: 100, ratePct: 10, years: 2, inflationPct: 10 });
    expect(r.realValue).toBeCloseTo(100, 1);
  });
});

describe('solveFor', () => {
  const base = { mode: 'sip' as const, amount: 5000, ratePct: 12, years: 10 };
  const target = finalOf(calculate(base));
  it('finds the amount, rate and years back', () => {
    expect(solveFor('amount', base, target)).toBeCloseTo(5000, 1);
    expect(solveFor('rate', base, target)).toBeCloseTo(12, 1);
    expect(solveFor('years', base, target)).toBe(10);
  });
  it('returns null when nothing fits', () => {
    expect(solveFor('years', { ...base, ratePct: 0, amount: 1 }, 1e9)).toBeNull();
    expect(solveFor('amount', base, 0)).toBeNull();
  });
  it('solves an FD payout for the rate', () => {
    const fd = { mode: 'fd' as const, amount: 100_000, ratePct: 7, years: 2, interest: 'payout' as const, payoutFreq: 4 as const };
    expect(solveFor('rate', fd, 114_000)).toBeCloseTo(7, 1);
  });
});

describe('history', () => {
  const hist: [string, number][] = [];
  for (let y = 2023; y <= 2026; y++) for (let m = 1; m <= 12; m++) hist.push([`${y}-${String(m).padStart(2, '0')}-01`, 10 * Math.pow(1.01, (y - 2023) * 12 + m - 1)]);
  it('backtests a SIP on real NAVs', () => {
    const b = sipBacktest(hist, 1000, 1)!;
    expect(b.months).toBe(12);
    expect(b.invested).toBe(12_000);
    expect(b.value).toBeGreaterThan(12_000);
    expect(sipBacktest(hist, 1000, 10)).toBeNull();
  });
  it('measures CAGR', () => {
    expect(cagrFromHistory(hist, 1)!).toBeCloseTo((Math.pow(1.01, 12) - 1) * 100, 1);
    expect(cagrFromHistory(hist, 9)).toBeNull();
  });
});

describe('months', () => {
  it('works for a few months and for odd periods', () => {
    const six = calculate({ mode: 'sip', amount: 1000, ratePct: 12.5, years: 0.5 });
    expect(six.invested).toBe(6000);
    expect(six.schedule.map((x) => Math.round(x.year * 12))).toEqual([1, 2, 3, 4, 5, 6]);
    const odd = calculate({ mode: 'lumpsum', amount: 100_000, ratePct: 7.25, years: 73 / 12 });
    expect(odd.value).toBeCloseTo(100_000 * Math.pow(1.0725, 73 / 12), 0);
    expect(odd.schedule.at(-1)!.year).toBeCloseTo(73 / 12, 6);
    expect(calculate({ mode: 'fd', amount: 1000, ratePct: 7, years: 1.5 }).schedule.map((x) => Math.round(x.year * 12))).toEqual([3, 6, 9, 12, 15, 18]);
  });
  it('labels periods', () => {
    expect(periodLabel(0.5)).toBe('6M');
    expect(periodLabel(2)).toBe('2Y');
    expect(periodLabel(73 / 12)).toBe('6Y 1M');
  });
});
