import { describe, expect, it } from 'vitest';
import { breakdown, currenciesHeld, recordHistory, series, type Holdings } from './assets';

const h: Holdings = {
  deposits: [{ id: 'd', bank: 'HDFC', kind: 'FD', type: 'NRE', currency: 'INR', amountMinor: 50_000_000, ratePct: 7, startOn: '2026-06-01', termMonths: 12, autoRenew: false, remindDays: 7 }],
  sips: [{ id: 's', name: 'Nifty', currency: 'INR', monthlyMinor: 1_000_000, day: 5, startOn: '2025-01-05', investedMinor: 20_000_000, valueMinor: 22_000_000 }],
  stocks: [
    { id: 'k', symbol: 'TCS', market: 'India', units: 10, investedMinor: 3_000_000, priceMinor: 350_000 },
    { id: 'u', symbol: 'AAPL', market: 'US', units: 1, investedMinor: 20_000, priceMinor: 23_000 },
  ],
  properties: [{ id: 'p', name: 'Pune flat', kind: 'Apartment', currency: 'INR', valueMinor: 900_000_000, loanMinor: 300_000_000, photos: [], docs: [] }],
  assets: [{ id: 'g', name: 'Gold coins', kind: 'Gold', currency: 'INR', valueMinor: 30_000_000 }],
  people: [
    { id: 'a', name: 'Rahul', direction: 'give', money: { minor: 5_000_000, currency: 'INR' }, payments: [] },
    { id: 'b', name: 'Mom', direction: 'take', money: { minor: 1_000_000, currency: 'INR' }, payments: [] },
  ],
};

describe('net worth breakdown', () => {
  it('adds every asset type and takes off loans and debts, per currency', () => {
    const b = breakdown('INR', 10_000_000, h, '2026-12-06');
    expect(b.assets.map((p) => [p.key, p.minor])).toEqual([
      ['accounts', 10_000_000],
      ['deposits', 50_000_000],
      ['sips', 22_000_000],
      ['stocks', 3_500_000],
      ['property', 900_000_000],
      ['metals', 30_000_000],
      ['lent', 5_000_000],
    ]);
    expect(b.liabilities.map((p) => [p.key, p.minor])).toEqual([
      ['loans', 300_000_000],
      ['owed', 1_000_000],
    ]);
    expect(b.total).toBe(1_020_500_000 - 301_000_000);
  });

  it('keeps currencies apart and drops empty parts', () => {
    const b = breakdown('USD', 0, h, '2026-12-06');
    expect(b.assets).toEqual([{ key: 'stocks', label: 'Stocks', minor: 23_000, tone: 'purple' }]);
    expect(b.liabilities).toEqual([]);
    expect(currenciesHeld(['AED'], h).sort()).toEqual(['AED', 'INR', 'USD']);
  });

  it('keeps a daily history for the trend', () => {
    let hist = recordHistory({}, '2026-12-05', { INR: 100 });
    hist = recordHistory(hist, '2026-12-06', { INR: 120, AED: 5 });
    hist = recordHistory(hist, '2026-12-06', { INR: 130, AED: 5 });
    expect(series(hist, 'INR')).toEqual([
      { date: '2026-12-05', minor: 100 },
      { date: '2026-12-06', minor: 130 },
    ]);
    expect(series(hist, 'AED')).toHaveLength(1);
    let long = {};
    for (let i = 0; i < 405; i++) long = recordHistory(long, `2025-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}` as never, { INR: i });
    expect(Object.keys(long)).toHaveLength(400);
  });
});

describe('credit cards in net worth', () => {
  it('takes what is owed off the total and lists it as owed', () => {
    const h = { deposits: [], sips: [], stocks: [], properties: [], assets: [], people: [] };
    const plain = breakdown('INR', 100_000, h, '2026-12-08');
    const withCard = breakdown('INR', 100_000, h, '2026-12-08', 30_000);
    expect(withCard.liabilities.find((x) => x.key === 'cards')?.minor).toBe(30_000);
    expect(withCard.total).toBe(plain.total - 30_000);
    expect(plain.liabilities.some((x) => x.key === 'cards')).toBe(false);
  });
});

describe('leaving parts out of the total', () => {
  const h = {
    deposits: [],
    sips: [],
    stocks: [],
    properties: [{ id: 'p', name: 'Flat', currency: 'INR', valueMinor: 500_000, loanMinor: 200_000 }],
    assets: [{ id: 'g', name: 'Gold', kind: 'Gold', currency: 'INR', valueMinor: 80_000 }],
    people: [],
  } as never;
  it('counts everything by default', () => {
    expect(breakdown('INR', 100_000, h, '2026-12-08').total).toBe(100_000 + 500_000 + 80_000 - 200_000);
  });
  it('drops the parts that are switched off', () => {
    const b = breakdown('INR', 100_000, h, '2026-12-08', 0, ['property', 'metals', 'loans']);
    expect(b.total).toBe(100_000);
    expect(b.assets.map((x) => x.key)).toEqual(['accounts']);
    expect(b.liabilities).toEqual([]);
  });
});
