import { describe, expect, it } from 'vitest';
import type { Sip, Stock } from './investments';
import { applyNavs, parseAmfiFull, parseMfapi, mergeFunds, mergeStocks, parseAmfi, parseCas, revalueFunds, symbolFromSearch, unitsPriceValue } from './holdings';

const CDSL = `
CONSOLIDATED ACCOUNT STATEMENT
HOLDING STATEMENT AS ON 30-11-2026
ISIN Security Current Bal Frozen Bal Pledge Bal Free Bal Market Price / Face Value Value (₹)
INE002A01018 RELIANCE INDUSTRIES LIMITED#EQUITY SHARES 10.000 -- -- 10.000 1,302.40 13,024.00
INE040A01034 HDFC BANK LIMITED - EQ NEW FV RE. 1/- 25.000 -- -- 25.000 1,750.00 43,750.00
Portfolio Value ₹ 56,774.00
`;
const NSDL = `Equities (E)
INE009A01021 INFOSYS LIMITED 5 1,800.50 9,002.50
INE002A01018 RELIANCE INDUSTRIES LTD 2 1,302.40 2,604.80`;
const CAMS = `
Folio No: 123456/78  PAN: ABCDE1234F
B205-Axis Bluechip Fund - Direct Growth - ISIN: INF846K01DP8(Advisor: DIRECT) Registrar : KFINTECH
Opening Unit Balance: 100.000
Closing Unit Balance: 1,234.567  NAV on 05-Dec-2026: INR 62.10  Total Cost Value: 60,000.00  Market Value on 05-Dec-2026: INR 76,666.61
`;

describe('parseCas', () => {
  it('reads a CDSL holding table', () => {
    expect(parseCas(CDSL)).toEqual([
      { kind: 'stock', isin: 'INE002A01018', name: 'RELIANCE INDUSTRIES LIMITED', units: 10, valueMinor: 1_302_400, priceMinor: 130_240 },
      { kind: 'stock', isin: 'INE040A01034', name: 'HDFC BANK LIMITED', units: 25, valueMinor: 4_375_000, priceMinor: 175_000 },
    ]);
  });
  it('adds the same share across two statements and reads short rows', () => {
    const r = parseCas(CDSL + NSDL);
    expect(r.find((h) => h.isin === 'INE002A01018')?.units).toBe(12);
    expect(r.find((h) => h.isin === 'INE009A01021')).toMatchObject({ units: 5, priceMinor: 180_050, name: 'INFOSYS LIMITED' });
  });
  it('reads an MF Central / CAMS fund block with cost', () => {
    expect(parseCas(CAMS)).toEqual([
      { kind: 'fund', isin: 'INF846K01DP8', name: 'B205-Axis Bluechip Fund - Direct Growth', units: 1234.567, valueMinor: 7_666_661, priceMinor: 6210, investedMinor: 6_000_000 },
    ]);
  });
  it('skips ISINs without numbers that add up', () => {
    expect(parseCas('INE111A01011 SOME LTD pledged nothing here')).toEqual([]);
  });
});

describe('helpers', () => {
  it('finds units × price = value', () => {
    expect(unitsPriceValue([10, 0, 10, 1302.4, 13024])).toEqual({ units: 10, price: 1302.4, value: 13024 });
    expect(unitsPriceValue([1, 2, 5])).toBeNull();
  });
  it('reads AMFI NAVs by both ISINs', () => {
    const navs = parseAmfi('Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date\n120465;INF846K01DP8;-;Axis Bluechip;62.5;05-Dec-2026\n1;INF000000001;INF000000002;X;N.A.;05-Dec-2026');
    expect(navs.get('INF846K01DP8')).toBe(62.5);
    expect(navs.has('INF000000001')).toBe(false);
  });
  it('prefers NSE in a Yahoo search reply', () => {
    expect(symbolFromSearch({ quotes: [{ symbol: 'RELIANCE.BO' }, { symbol: 'RELIANCE.NS' }] })).toBe('RELIANCE.NS');
    expect(symbolFromSearch({ quotes: [{ symbol: 'X.BO' }] })).toBe('X.BO');
    expect(symbolFromSearch({})).toBeNull();
  });
});

describe('merge', () => {
  const typed: Stock = { id: 's1', symbol: 'RELIANCE', market: 'India', units: 3, investedMinor: 300_000, priceMinor: 120_000 };
  const oldSync: Stock = { id: 's2', symbol: 'TCS.NS', market: 'India', units: 1, investedMinor: 1, priceMinor: 1, source: 'zerodha', isin: 'INE467B01029' };
  it('replaces a source as a whole and a typed duplicate, keeps the rest', () => {
    const us: Stock = { id: 's3', symbol: 'AAPL', market: 'US', units: 1, investedMinor: 1, priceMinor: 1 };
    const r = mergeStocks([typed, oldSync, us], [{ kind: 'stock', isin: 'INE002A01018', symbol: 'RELIANCE.NS', name: 'Reliance', units: 10, priceMinor: 130_000 }], 'zerodha', 'T');
    expect(r.map((s) => s.symbol)).toEqual(['AAPL', 'RELIANCE.NS']);
    expect(r[1]).toMatchObject({ units: 10, priceMinor: 130_000, investedMinor: 1_300_000, source: 'zerodha', isin: 'INE002A01018', priceAt: 'T' });
  });
  it('keeps the id and cost of a holding seen before', () => {
    const r = mergeStocks([oldSync], [{ kind: 'stock', isin: 'INE467B01029', name: 'TCS', units: 2, valueMinor: 800_000 }], 'cas', 'T');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 's2', symbol: 'TCS.NS', units: 2, priceMinor: 400_000, investedMinor: 1, source: 'cas' });
  });
  it('merges funds, keeping a SIP amount you set', () => {
    const sip: Sip = { id: 'f1', name: 'My Axis', currency: 'INR', monthlyMinor: 500_000, day: 5, startOn: '2025-01-05', investedMinor: 1, isin: 'INF846K01DP8' };
    const r = mergeFunds([sip], [{ kind: 'fund', isin: 'INF846K01DP8', name: 'Axis Bluechip', units: 100, valueMinor: 620_000, investedMinor: 500_000 }], 'cas', '2026-12-06');
    expect(r).toEqual([{ id: 'f1', name: 'My Axis', currency: 'INR', monthlyMinor: 500_000, day: 5, startOn: '2025-01-05', investedMinor: 500_000, valueMinor: 620_000, isin: 'INF846K01DP8', units: 100, source: 'cas' }]);
    expect(revalueFunds(r, new Map([['INF846K01DP8', 65]]))[0]!.valueMinor).toBe(650_000);
  });
});

describe('NAV', () => {
  const sip: Sip = { id: 'f', name: 'Axis', currency: 'INR', monthlyMinor: 0, day: 1, startOn: '2026-01-01', investedMinor: 1, isin: 'INF846K01DP8', units: 10 };
  it('keeps the old NAV as previous when the date moves', () => {
    const d1 = applyNavs([sip], parseAmfiFull('120465;INF846K01DP8;-;Axis;60;04-Dec-2026'));
    expect(d1[0]).toMatchObject({ schemeCode: '120465', nav: 60, navDate: '04-Dec-2026', valueMinor: 60_000 });
    expect(d1[0]!.prevNav).toBeUndefined();
    const same = applyNavs(d1, parseAmfiFull('120465;INF846K01DP8;-;Axis;60;04-Dec-2026'));
    expect(same[0]!.prevNav).toBeUndefined();
    const d2 = applyNavs(d1, parseAmfiFull('120465;INF846K01DP8;-;Axis;61.5;05-Dec-2026'));
    expect(d2[0]).toMatchObject({ nav: 61.5, prevNav: 60, valueMinor: 61_500 });
  });
  it('reads mfapi history oldest first', () => {
    expect(parseMfapi({ data: [{ date: '05-12-2026', nav: '61.5' }, { date: '04-12-2026', nav: '60' }, { date: 'x', nav: '1' }] })).toEqual([
      ['2026-12-04', 60],
      ['2026-12-05', 61.5],
    ]);
  });
});
