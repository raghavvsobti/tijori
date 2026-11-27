import { describe, expect, it } from 'vitest';
import { incomeTax, taxZone, tdsRefund } from './tax';

const rs = (n: number) => n * 100;

describe('incomeTax · India new regime FY 2026-27', () => {
  it.each([
    [2_00_123, 'nri', 0],
    [4_00_000, 'nri', 0],
    [6_50_000, 'nri', 13_000],
    [12_00_000, 'nri', 62_400],
    [12_00_000, 'resident', 0],
    [12_00_100, 'resident', 104],
    [13_00_000, 'resident', 78_000],
    [25_00_000, 'nri', 3_43_200],
  ] as const)('Rs %i taxable for %s owes Rs %i including 4%% cess', (income, residency, tax) => {
    expect(incomeTax(rs(income), { fy: '2026-27', residency }).total).toBe(rs(tax));
  });

  it('breaks the tax down by slab', () => {
    const r = incomeTax(rs(6_50_000), { fy: '2026-27', residency: 'nri' });
    expect(r.slabs).toEqual([
      { from: 0, to: rs(4_00_000), ratePct: 0, tax: 0 },
      { from: rs(4_00_000), to: rs(6_50_000), ratePct: 5, tax: rs(12_500) },
    ]);
    expect(r.cess).toBe(rs(500));
  });

  it('caps a resident just above Rs 12 L at the income over 12 L (marginal relief)', () => {
    const r = incomeTax(rs(12_00_100), { fy: '2026-27', residency: 'resident' });
    expect(r.marginalRelief).toBeGreaterThan(0);
    expect(r.total).toBe(rs(104));
  });

  it('gives NRIs no rebate and no marginal relief', () => {
    expect(incomeTax(rs(12_00_100), { fy: '2026-27', residency: 'nri' }).marginalRelief).toBe(0);
  });

  it('throws for a year with no slab table', () => {
    expect(() => incomeTax(1, { fy: '2030-31', residency: 'nri' })).toThrow(RangeError);
  });
});

describe('taxZone', () => {
  it.each([
    [2_00_123, 'green'],
    [4_00_000, 'green'],
    [6_50_000, 'yellow'],
    [10_00_000, 'orange'],
    [12_00_001, 'red'],
  ] as const)('Rs %i is in the %s zone', (income, zone) => {
    expect(taxZone(rs(income))).toBe(zone);
  });
});

describe('tdsRefund', () => {
  it('returns TDS withheld beyond the tax due', () => {
    expect(tdsRefund(rs(62_438), 0)).toBe(rs(62_438));
    expect(tdsRefund(rs(10_000), rs(13_000))).toBe(0);
  });
});
