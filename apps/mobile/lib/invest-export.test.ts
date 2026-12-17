import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Deposit, Sip, Stock } from './investments';
import { exportFileName, investmentSheets, investmentWorkbook, labelsFor } from './invest-export';
import { checkAll } from './guidance';
import { col, crc32, utf8 } from './xlsx';

const stock = (id: string, symbol: string, units: number, invested: number, price: number, market: Stock['market'] = 'India'): Stock => ({
  id,
  symbol: `${symbol}.NS`,
  market,
  units,
  investedMinor: invested * 100,
  priceMinor: Math.round(price * 100),
});
const fund = (id: string, name: string, invested: number, value: number, isin?: string): Sip => ({
  id,
  name,
  currency: 'INR',
  monthlyMinor: 0,
  day: 1,
  startOn: '2024-01-01',
  investedMinor: invested * 100,
  valueMinor: value * 100,
  ...(isin ? { isin } : {}),
});

const stocks: Stock[] = [
  stock('s1', 'NIFTYBEES', 2000, 590155, 325.9),
  stock('s2', 'BSE', 50, 52811, 2612.94),
  stock('s3', 'TMPV', 60, 44908, 372.32),
  stock('s4', 'GOLDBEES', 230, 25286, 102.97),
  stock('s5', 'EMAAR', 100, 1000, 14, 'UAE'),
];
const sips: Sip[] = [
  fund('f1', 'Motilal Oswal Midcap Fund - Direct Growth', 529000, 571808, 'INF247L01445'),
  fund('f2', 'Parag Parikh Flexi Cap Fund - Direct Growth', 192698, 213682),
  fund('f3', 'MOTILAL OSWAL MIDCAP FUND DIRECT GROWTH', 1000, 1100, 'INF247L01445'),
];
const deposits: Deposit[] = [{ id: 'd1', bank: 'HDFC Bank', kind: 'FD', type: 'Local', currency: 'INR', amountMinor: 500000_00, ratePct: 7.1, startOn: '2026-01-10', termMonths: 12, autoRenew: false, remindDays: 7 }];

describe('xlsx writer', () => {
  it('names columns and encodes text', () => {
    expect([col(0), col(25), col(26), col(27)]).toEqual(['A', 'Z', 'AA', 'AB']);
    expect([...utf8('₹')]).toEqual([0xe2, 0x82, 0xb9]);
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
  });
});

describe('investments export', () => {
  it('labels holdings by name and ticker', () => {
    expect(labelsFor({ kind: 'stock', name: 'NIFTYBEES', code: 'NIFTYBEES', currency: 'INR' })).toEqual({ type: 'ETF', category: 'Index: Nifty 50', group: 'Index ETFs and funds' });
    expect(labelsFor({ kind: 'stock', name: 'JUNIORBEES', code: 'JUNIORBEES', currency: 'INR' }).category).toBe('Index: Next 50');
    expect(labelsFor({ kind: 'stock', name: 'GOLDBEES', code: 'GOLDBEES', currency: 'INR' }).group).toBe('Gold and silver');
    expect(labelsFor({ kind: 'stock', name: 'TATASTEEL', code: 'TATASTEEL', currency: 'INR' }).group).toBe('Shares: Tata group');
    expect(labelsFor({ kind: 'fund', name: 'Nippon India Small Cap Fund', code: '', currency: 'INR' }).group).toBe('Mid and small cap funds');
    expect(labelsFor({ kind: 'fund', name: 'quant Multi Asset Allocation Fund', code: '', currency: 'INR' }).group).toBe('Flexi cap and multi asset funds');
    expect(labelsFor({ kind: 'fund', name: 'Nippon India Nifty Next 50 Junior BeES FoF', code: '', currency: 'INR' }).category).toBe('Index: Next 50');
  });

  it('makes one Holdings sheet per currency, then Summary, deposits and notes', () => {
    const sheets = investmentSheets({ stocks, sips, deposits, today: '2026-12-17' });
    expect(sheets.map((s) => s.name)).toEqual(['Holdings INR', 'Holdings AED', 'Summary', 'Fixed deposits', 'Notes']);
    const inr = sheets[0]!;
    // Header on row 4, then holdings biggest first; the two Motilal lines fold into one.
    expect(inr.rows[3]!.map((c) => c?.v)).toContain('Price trend');
    const names = inr.rows.slice(4, 10).map((r) => r[0]?.v);
    expect(names[0]).toBe('NIFTYBEES');
    expect(names.filter((n) => /motilal/i.test(String(n)))).toHaveLength(1);
    expect(inr.rows[4]![9]!.v).toBe('Not checked');
  });

  it('fills the price trend from the guidance check', () => {
    const checks = checkAll([{ id: 's2', kind: 'stock', name: 'BSE', currency: 'INR', valueMinor: 13064700, investedMinor: 5281100 }], {
      s2: { last: 2600, sma50: 2400, sma200: 2000, rsi14: 55, high52: 2700, low52: 1500, fromHighPct: -3, change3mPct: 10, change1yPct: 60 },
    });
    const sheets = investmentSheets({ stocks, sips, deposits, checks, today: '2026-12-17' });
    const bse = sheets[0]!.rows.find((r) => r[0]?.v === 'BSE')!;
    expect(bse[9]!.v).toBe('Rising');
    expect(String(bse[10]!.v)).toMatch(/^50 units\. /);
  });

  it('puts FDs, property and gold in Holdings, and leaves out the kinds not picked', () => {
    const properties = [{ id: 'p1', name: 'Flat in Pune', kind: 'Apartment' as const, currency: 'INR' as const, boughtMinor: 50_00_000_00, valueMinor: 70_00_000_00, photos: [], docs: [] }];
    const assets = [
      { id: 'a1', name: 'Gold coins', kind: 'Gold' as const, currency: 'INR' as const, valueMinor: 3_00_000_00, investedMinor: 2_00_000_00, grams: 25 },
      { id: 'a2', name: 'EPF', kind: 'PF / PPF' as const, currency: 'INR' as const, valueMinor: 9_00_000_00 },
    ];
    const all = investmentSheets({ stocks, sips, deposits, properties, assets, today: '2026-12-17' })[0]!;
    const labels = all.rows.map((r) => r[0]?.v);
    expect(labels).toEqual(expect.arrayContaining(['HDFC Bank FD', 'Flat in Pune', 'Gold coins', 'EPF']));
    const fd = all.rows.find((r) => r[0]?.v === 'HDFC Bank FD')!;
    expect(fd[3]!.v).toBe('Fixed deposits');
    expect(fd[9]!.v).toBe('Fixed rate');
    expect(Number(fd[5]!.v)).toBeGreaterThan(Number(fd[4]!.v));

    const some = investmentSheets({ stocks, sips, deposits, properties, assets, kinds: ['sips', 'metals'], today: '2026-12-17' });
    expect(some.map((x) => x.name)).toEqual(['Holdings', 'Summary', 'Notes']);
    const got = some[0]!.rows
      .slice(4)
      .map((r) => r[1]?.v)
      .filter(Boolean);
    expect(new Set(got)).toEqual(new Set(['Fund', 'Gold']));
  });

  it('writes a zip that starts like an xlsx', () => {
    const bytes = investmentWorkbook({
      stocks,
      sips,
      deposits,
      properties: [{ id: 'p1', name: 'Flat in Pune', kind: 'Apartment', currency: 'INR', boughtMinor: 50_00_000_00, valueMinor: 70_00_000_00, photos: [], docs: [] }],
      today: '2026-12-17',
    });
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(exportFileName('2026-12-17')).toBe('Tijori investments 17 Dec 2026.xlsx');
    if (process.env.TIJORI_XLSX_OUT) writeFileSync(process.env.TIJORI_XLSX_OUT, bytes);
  });
});
