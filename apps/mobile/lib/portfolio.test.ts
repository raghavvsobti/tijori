import { describe, expect, it } from 'vitest';
import type { Sip, Stock } from './investments';
import { foldRows, fundGroups, fundRow, seriesChange, stockRow, summarize, viewRows } from './portfolio';

const infy: Stock = { id: 'a', symbol: 'INFY.NS', market: 'India', units: 10, investedMinor: 1_500_000, priceMinor: 180_000, prevCloseMinor: 175_000, source: 'zerodha', name: 'Infosys' };
const tcs: Stock = { id: 'b', symbol: 'TCS', market: 'India', units: 2, investedMinor: 900_000, priceMinor: 400_000 };
const fund: Sip = { id: 'f', name: 'Axis', currency: 'INR', monthlyMinor: 0, day: 1, startOn: '2026-01-01', investedMinor: 50_000_00, valueMinor: 61_500_00, units: 1000, nav: 61.5, prevNav: 60, source: 'cas' };

describe('portfolio', () => {
  it('builds a stock row with returns and day change', () => {
    expect(stockRow(infy)).toMatchObject({ name: 'Infosys', code: 'INFY', avgMinor: 150_000, current: 1_800_000, returns: 300_000, returnsPct: 20, day: 50_000 });
    expect(stockRow(infy).dayPct).toBeCloseTo(2.857, 2);
    expect(stockRow(tcs)).toMatchObject({ name: 'TCS', source: 'manual', day: null, dayPct: null, returns: -100_000 });
  });
  it('builds a fund row from NAVs', () => {
    expect(fundRow(fund)).toMatchObject({ current: 6_150_000, returns: 1_150_000, day: 150_000, ltpMinor: 6150, avgMinor: 5000 });
  });
  it('sums up', () => {
    const s = summarize([stockRow(infy), stockRow(tcs)]);
    expect(s).toMatchObject({ current: 2_600_000, invested: 2_400_000, returns: 200_000, day: 50_000 });
    expect(s.dayPct).toBeCloseTo((50_000 / 2_550_000) * 100, 5);
  });
  it('sorts and filters', () => {
    const rows = [stockRow(infy), stockRow(tcs), fundRow(fund)];
    expect(viewRows(rows, 'all', 'current').map((r) => r.id)).toEqual(['f', 'a', 'b']);
    expect(viewRows(rows, 'all', 'current', true).map((r) => r.id)).toEqual(['b', 'a', 'f']);
    expect(viewRows(rows, 'losers', 'current').map((r) => r.id)).toEqual(['b']);
    expect(viewRows(rows, 'zerodha', 'name').map((r) => r.id)).toEqual(['a']);
    expect(viewRows(rows, 'all', 'day').map((r) => r.id)).toEqual(['f', 'a', 'b']);
    expect(viewRows(rows, 'all', 'name').map((r) => r.name)).toEqual(['Axis', 'Infosys', 'TCS']);
  });
  it('measures a series', () => {
    expect(seriesChange([100, 90, 110])).toBe(10);
    expect(seriesChange([5])).toBeNull();
  });
});

describe('foldRows', () => {
  it('adds up the same scheme from two places', () => {
    const a = { ...fundRow(fund), id: 'a', name: 'PARAG PARIKH FLEXI CAP', tags: ['Zerodha'] };
    const b = { ...fundRow(fund), id: 'b', name: 'Parag Parikh Flexi Cap', tags: ['CAS'] };
    const [r] = foldRows([a, b], () => 'pp');
    expect(r).toMatchObject({ name: 'Parag Parikh Flexi Cap', units: 2000, current: 12_300_000, invested: 10_000_000, returns: 2_300_000, ids: ['a', 'b'], tags: ['Zerodha', 'CAS'], day: 300_000 });
    expect(r!.returnsPct).toBeCloseTo(23, 6);
  });
});

describe('fundGroups', () => {
  it('joins by ISIN or by name, transitively', () => {
    const g = fundGroups(
      [
        { id: 'soa', name: 'Nippon India Nifty Next 50 Junior BeES FoF Direct Growth', isin: 'INF204KB1882' },
        { id: 'demat', name: 'NIPPON INDIA JUNIOR BEES FOF DIRECT GROWTH', isin: 'INF204KB1882' },
        { id: 'z', name: 'Nippon India Junior BeES FoF - Direct' },
        { id: 'other', name: 'HDFC Mid Cap' },
      ],
      (n) =>
        n
          .toLowerCase()
          .replace(/[^a-z]/g, '')
          .replace(/direct|growth|nifty|next|50/g, ''),
    );
    expect(g.get('soa')).toBe(g.get('demat'));
    expect(g.get('z')).toBe(g.get('soa'));
    expect(g.get('other')).not.toBe(g.get('soa'));
  });
});
