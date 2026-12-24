import { describe, expect, it } from 'vitest';
import { checkAll, guidancePrompt, health, ipoPrompt, judge, rsi, technicals, type HoldingInput } from './guidance';

const rising = Array.from({ length: 260 }, (_, i) => 100 + i * 0.5 + Math.sin(i) * 2);
const falling = Array.from({ length: 260 }, (_, i) => 300 - i * 0.8 + Math.sin(i) * 2);
const h = (id: string, valueMinor: number, investedMinor: number, kind: 'stock' | 'fund' = 'stock'): HoldingInput => ({ id, kind, name: id, symbol: id, currency: 'INR', valueMinor, investedMinor });

describe('technicals', () => {
  it('needs about a month of prices', () => {
    expect(technicals([1, 2, 3])).toBeNull();
  });

  it('reads averages, RSI and distance from the high', () => {
    const t = technicals(rising)!;
    expect(t.sma200).toBeLessThan(t.last);
    expect(t.sma50).toBeGreaterThan(t.sma200!);
    expect(t.fromHighPct).toBeGreaterThan(-3);
    expect(t.change1yPct).toBeGreaterThan(100);
  });

  it('RSI runs high on steady gains and low on steady losses', () => {
    expect(rsi(Array.from({ length: 30 }, (_, i) => 100 + i))).toBe(100);
    expect(rsi(Array.from({ length: 30 }, (_, i) => 100 - i))).toBe(0);
    expect(rsi([1, 2])).toBeUndefined();
  });
});

describe('judge', () => {
  it('calls a long uptrend strong and a long downtrend weak', () => {
    expect(judge(h('UP', 120, 100), technicals(rising), 10).verdict).toBe('strong');
    const down = judge(h('DOWN', 60, 100), technicals(falling), 10);
    expect(down.verdict).toBe('weak');
    expect(down.reasons[0]).toMatch(/200-day|below/);
    expect(down.reasons.join(' ')).toMatch(/You are down 40% on what you paid/);
  });

  it('flags one share that is a big part of the portfolio', () => {
    expect(judge(h('BIG', 100, 100), technicals(rising), 40).reasons.join(' ')).toMatch(/40% of your INR money is in this one share/);
  });

  it('says watch when there is no price history', () => {
    const c = judge(h('X', 100, 100), null, 5);
    expect(c.verdict).toBe('watch');
    expect(c.reasons).toContain('No price history found, so no trend check.');
  });
});

describe('portfolio', () => {
  const checks = checkAll([h('A', 60_000, 50_000), h('B', 30_000, 40_000), h('C', 10_000, 10_000, 'fund')], { A: technicals(rising), B: technicals(falling), C: null });

  it('weights within the currency and puts weak first', () => {
    expect(checks.map((c) => c.id)).toEqual(['B', 'C', 'A']);
    expect(checks.find((c) => c.id === 'A')!.weightPct).toBeCloseTo(60);
  });

  it('notes concentration and the fixed deposit share', () => {
    const [x] = health(checks, { INR: 900_000 });
    expect(x!.top).toEqual({ name: 'A', weightPct: 60 });
    expect(x!.losers).toBe(1);
    expect(x!.equityPct).toBeCloseTo(10);
    expect(x!.notes.join(' ')).toMatch(/A is 60% of your money here/);
    expect(x!.notes.join(' ')).toMatch(/Only 10% is in shares and funds/);
  });

  it('writes a prompt with weights, and amounts only when asked', () => {
    expect(health(checks.slice(0, 1).map((c) => ({ ...c, weightPct: 100 })))[0]!.notes[0]).toMatch(/All of this is in one/);
    const quiet = guidancePrompt(checks, health(checks), { today: '2026-12-17', amounts: false });
    expect(quiet).toContain('Today is 2026-12-17');
    expect(quiet).toContain('60.0% of INR');
    expect(quiet).not.toContain('600');
    expect(quiet).toMatch(/IPOs/);
    expect(quiet).toMatch(/very simple English/);
    expect(quiet).toContain('| Falling |');
    expect(guidancePrompt(checks, health(checks), { today: '2026-12-17', amounts: true })).toContain('INR 600');
  });

  it('writes an IPO prompt for the markets held', () => {
    expect(ipoPrompt(['India (NSE and BSE)'], '2026-12-17')).toMatch(/India \(NSE and BSE\)[\s\S]*grey market premium/);
  });
});
