import { describe, expect, it } from 'vitest';
import type { Sip, Stock } from './investments';
import { applyNavs, etfSymbol, fundKey, isEtf, matchScheme, parseAmfiFull, parseCasSummary, parseMfapi, mergeFunds, mergeStocks, parseAmfi, parseCas, revalueFunds, symbolFromSearch, unitsPriceValue } from './holdings';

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
    expect(parseCas(CAMS)).toEqual([{ kind: 'fund', isin: 'INF846K01DP8', name: 'B205-Axis Bluechip Fund - Direct Growth', units: 1234.567, valueMinor: 7_666_661, priceMinor: 6210, investedMinor: 6_000_000 }]);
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
  it('keeps the id and cost of a holding the same source listed before', () => {
    const r = mergeStocks([oldSync], [{ kind: 'stock', isin: 'INE467B01029', name: 'TCS', units: 2, valueMinor: 800_000 }], 'zerodha', 'T');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 's2', symbol: 'TCS.NS', units: 2, priceMinor: 400_000, investedMinor: 1, source: 'zerodha' });
  });
  it('does not take over another broker line', () => {
    const r = mergeStocks([oldSync], [{ kind: 'stock', isin: 'INE467B01029', name: 'TCS', units: 2, valueMinor: 800_000 }], 'groww', 'T');
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual(oldSync);
    expect(r[1]).toMatchObject({ units: 2, source: 'groww' });
  });
  it('leaves a holding to the broker when a CAS lists it too', () => {
    const cas = [{ kind: 'stock' as const, symbol: 'TCS.NS', name: 'TCS', units: 1, valueMinor: 400_000 }];
    expect(mergeStocks([oldSync], cas, 'cas', 'T')).toEqual([oldSync]);
    const casRow: Stock = { ...oldSync, id: 'c1', source: 'cas', isin: undefined as unknown as string };
    delete (casRow as Partial<Stock>).isin;
    const r = mergeStocks([casRow], [{ kind: 'stock', symbol: 'TCS.NS', name: 'TCS', units: 1, priceMinor: 1 }], 'zerodha', 'T');
    expect(r.map((x) => x.source)).toEqual(['zerodha']);
  });
  it('drops a CAS fund that Zerodha already syncs (same scheme and units)', () => {
    const z: Sip = { id: 'z', name: 'HDFC MID CAP FUND DIRECT GROWTH', currency: 'INR', monthlyMinor: 0, day: 1, startOn: '2026-01-01', investedMinor: 9_259_600, units: 442.599, source: 'zerodha', isin: 'INF179K01XQ0' };
    const r = mergeFunds(
      [z],
      [
        { kind: 'fund', name: 'HDFC MF - HDFC MID CAP FUND DIRECT PLAN GROWTH', units: 442.599, valueMinor: 10_250_372 },
        { kind: 'fund', name: 'HDFC Mid Cap Fund - Direct Plan - Growth Option', units: 301.298, valueMinor: 6_977_911 },
      ],
      'cas',
      '2026-12-07',
    );
    expect(r.map((x) => [x.source, x.units])).toEqual([
      ['zerodha', 442.599],
      ['cas', 301.298],
    ]);
  });
  it('knows a renamed scheme by its units', () => {
    const z: Sip = { id: 'z', name: 'QUANT MULTI ASSET ALLOCATION FUND - DIRECT', currency: 'INR', monthlyMinor: 0, day: 1, startOn: '2026-01-01', investedMinor: 10_000_000, valueMinor: 11_400_000, units: 656.956, source: 'zerodha' };
    const r = mergeFunds(
      [z],
      [
        { kind: 'fund', name: 'QUANT UNCONSTRAINED FUND-DIRECT - GROWTH', units: 656.956, valueMinor: 11_412_810 },
        { kind: 'fund', name: 'Other Fund - Direct', units: 656.956, valueMinor: 50_000 },
      ],
      'cas',
      '2026-12-07',
    );
    expect(r.map((x) => x.name)).toEqual(['QUANT MULTI ASSET ALLOCATION FUND - DIRECT', 'Other Fund - Direct']);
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
    expect(
      parseMfapi({
        data: [
          { date: '05-12-2026', nav: '61.5' },
          { date: '04-12-2026', nav: '60' },
          { date: 'x', nav: '1' },
        ],
      }),
    ).toEqual([
      ['2026-12-04', 60],
      ['2026-12-05', 61.5],
    ]);
  });
});

// Shape of MF Central's "Consolidated Account Summary" (made-up folios), as the PDF reader lays it out.
const SUMMARY = `Consolidated Account Summary
( As on Date: 07-Dec-2026 )
SoA Holdings Demat Holdings
Invested Value Balance Market Value Gain/Loss
Folio No. Scheme Details NAV Date NAV
(INR) Units (INR) (Absolute)
42,807.90
11111111111 Motilal Oswal Midcap Fund - Direct Plan Growth 5,29,000.00 4,675.690 04-Dec-2026 122.2938 5,71,807.90
(+8.10%)
NIPPON INDIA SMALL CAP FUND - DIRECT GROWTH PLAN 15,096.99
222222222222 1,45,500.00 780.638 04-Dec-2026 205.7253 1,60,596.99
GROWTH OPTION (+10.40%)
Groww Nifty Non-Cyclical Consumer Index Fund - Direct Plan - 307.09
3333333333 18,500.00 1,753.395 04-Dec-2026 10.7261 18,807.09
Growth (+1.70%)
0.00
11111111111 quant Mid Cap Fund - Direct Plan 0.00 0.000 04-Dec-2026 243.6717 0.00
(+0.00%)
Total 7,51,211.98
Client Id Scheme Details NAV Date NAV
(INR) Units (INR) (Absolute)
0.00
12345678-87654321 NIPPON INDIA MF-NIPPON INDIA ETF NIFTY 50 BEES 0.00 2,227.0000 0.0000 6,54,893.89
(+0.00%)
PPFAS MF-PARAG PARIKH FLEXI CAP FUND-DIRECT 0.00
12345678-11111111 0.00 1,595.4590 0.0000 1,53,737.79
PLAN-GROWTH OPTION (+0.00%)
0.00
12345678-11111111 NIPPON INDIA MF-NIPPON INDIA ETF NIFTY 50 BEES 0.00 67.0000 0.0000 19,702.69
(+0.00%)
Total 8,28,334.37`;

describe('MF Central summary', () => {
  it('reads SoA and demat rows, wrapped names and all', () => {
    const r = parseCasSummary(SUMMARY);
    expect(r.map((h) => h.name)).toEqual([
      'Motilal Oswal Midcap Fund - Direct Plan Growth',
      'NIPPON INDIA SMALL CAP FUND - DIRECT GROWTH PLAN GROWTH OPTION',
      'Groww Nifty Non-Cyclical Consumer Index Fund - Direct Plan - Growth',
      'NIPPON INDIA ETF NIFTY 50 BEES',
      'PARAG PARIKH FLEXI CAP FUND-DIRECT PLAN-GROWTH OPTION',
    ]);
    expect(r[0]).toEqual({ kind: 'fund', name: 'Motilal Oswal Midcap Fund - Direct Plan Growth', units: 4675.69, valueMinor: 57_180_790, priceMinor: 12_229, investedMinor: 52_900_000 });
    expect(r[3]).toMatchObject({ kind: 'stock', symbol: 'NIFTYBEES.NS', units: 2294, valueMinor: 65_489_389 + 1_970_269 });
    expect(r[3]!.investedMinor).toBeUndefined();
    expect(parseCas(SUMMARY)).toHaveLength(5);
  });
  it('matches a fund to AMFI by name, plan and option', () => {
    const navs = parseAmfiFull(
      [
        '1;INF247L01445;-;Motilal Oswal Midcap Fund - Direct Plan - Growth Option;122.29;04-Dec-2026',
        '2;INF247L01452;-;Motilal Oswal Midcap Fund - Regular Plan - Growth Option;110;04-Dec-2026',
        '3;INF247L01460;-;Motilal Oswal Midcap Fund - Direct Plan - IDCW;20;04-Dec-2026',
        '4;INF204KB14I2;-;Nippon India ETF Nifty 50 BeES;290;04-Dec-2026',
      ].join('\n'),
    );
    expect(matchScheme('Motilal Oswal Midcap Fund - Direct Plan Growth', navs)?.isin).toBe('INF247L01445');
    expect(matchScheme('NIPPON INDIA ETF NIFTY 50 BEES', navs)?.isin).toBe('INF204KB14I2');
    expect(matchScheme('Some Other Fund - Direct', navs)).toBeNull();
    const sip: Sip = { id: 'x', name: 'Motilal Oswal Midcap Fund - Direct Plan Growth', currency: 'INR', monthlyMinor: 0, day: 1, startOn: '2026-01-01', investedMinor: 1, units: 10 };
    expect(applyNavs([sip], navs)[0]).toMatchObject({ isin: 'INF247L01445', schemeCode: '1', valueMinor: 122_290 });
  });
});

describe('fund identity and ETFs', () => {
  it('reads the same scheme the same way across sources', () => {
    expect(fundKey('PPFAS MF-PARAG PARIKH FLEXI CAP FUND-DIRECT PLAN-GROWTH OPTION')).toBe(fundKey('Parag Parikh Flexi Cap Fund - Direct Plan Growth'));
    expect(fundKey('HDFC Mid Cap Fund - Regular Plan - Growth')).not.toBe(fundKey('HDFC Mid Cap Fund - Direct Plan - Growth'));
  });
  it('tells ETFs from funds of funds and knows the big BeES', () => {
    expect(isEtf('NIPPON INDIA ETF NIFTY BANK BEES')).toBe(true);
    expect(isEtf('NIPPON INDIA JUNIOR BEES FOF - DIRECT - GROWTH')).toBe(false);
    expect(etfSymbol('NIPPON INDIA ETF NIFTY NEXT 50 JUNIOR BEES')).toBe('JUNIORBEES.NS');
    expect(etfSymbol('NIPPON INDIA ETF NIFTY 50 BEES')).toBe('NIFTYBEES.NS');
    expect(etfSymbol('NIPPON INDIA ETF GOLD BEES')).toBe('GOLDBEES.NS');
    expect(etfSymbol('NIPPON INDIA ETF NIFTY IT')).toBe('ITBEES.NS');
  });
});

describe('MF Central summary as phone PDF readers lay it out', () => {
  it('finds a wrapped name with the gain line in between, or after the row', () => {
    const a = `Folio No. Scheme Details NAV Date NAV
NIPPON INDIA SMALL CAP FUND - DIRECT GROWTH PLAN
15,096.99
222222222222 1,45,500.00 780.638 04-Dec-2026 205.7253 1,60,596.99
GROWTH OPTION
(+10.40%)
Groww Nifty Non-Cyclical Consumer Index Fund - Direct Plan -
307.09
3333333333 18,500.00 1,753.395 04-Dec-2026 10.7261 18,807.09
Growth
(+1.70%)`;
    expect(parseCasSummary(a).map((h) => [h.name, h.units])).toEqual([
      ['NIPPON INDIA SMALL CAP FUND - DIRECT GROWTH PLAN GROWTH OPTION', 780.638],
      ['Groww Nifty Non-Cyclical Consumer Index Fund - Direct Plan - Growth', 1753.395],
    ]);
  });
  it('never drops a row whose name it cannot find', () => {
    expect(parseCasSummary('15,096.99\n444444 1,000.00 10.000 04-Dec-2026 110.00 1,100.00\n(+10.00%)')).toEqual([{ kind: 'fund', name: 'Folio 444444', units: 10, valueMinor: 110_000, priceMinor: 11_000, investedMinor: 100_000 }]);
  });
});

describe('same share at two brokers', () => {
  it('keeps both and adds up, whichever syncs first', () => {
    const bees = (units: number) => ({ kind: 'stock' as const, isin: 'INF204KB14I2', symbol: 'NIFTYBEES.NS', name: 'Nippon Nifty BeES', units, priceMinor: 28_000 });
    const afterZ = mergeStocks([], [bees(100)], 'zerodha', 'T');
    const both = mergeStocks(afterZ, [bees(40)], 'groww', 'T');
    expect(both.map((x) => [x.source, x.units]).sort()).toEqual([
      ['groww', 40],
      ['zerodha', 100],
    ]);
    expect(new Set(both.map((x) => x.id)).size).toBe(2);
    // a later Zerodha sync replaces only Zerodha's line
    const again = mergeStocks(both, [bees(110)], 'zerodha', 'T2');
    expect(again.map((x) => [x.source, x.units]).sort()).toEqual([
      ['groww', 40],
      ['zerodha', 110],
    ]);
  });
});
