import { describe, expect, it } from 'vitest';
import type { HoldingRow } from './portfolio';
import { before, compare, estimatedBefore, fallingStreak, freshness, keep, reportPrompt, signals, snapshotOf, trend, type Snapshot } from './invest-history';
import { routineReminders } from './routine-reminders';
import { DEFAULT_NOTIFY } from './notify-settings';

const row = (id: string, kind: 'stock' | 'fund', units: number, value: number, day: number | null = 0): HoldingRow => ({
  id,
  kind,
  name: id,
  code: id.toUpperCase(),
  source: 'manual',
  currency: 'INR',
  units,
  avgMinor: 0,
  ltpMinor: 0,
  current: value,
  invested: value,
  returns: 0,
  returnsPct: 0,
  day,
  dayPct: null,
});

const mon = snapshotOf([row('bse', 'stock', 10, 100_000), row('nifty', 'stock', 100, 500_000), row('flexi', 'fund', 50, 200_000)], '2026-12-21T19:00');
const tue = snapshotOf([row('bse', 'stock', 10, 94_000), row('nifty', 'stock', 120, 606_000), row('flexi', 'fund', 50, 202_000), row('new', 'stock', 1, 5_000)], '2026-12-22T19:00');

describe('investment history', () => {
  it('keeps one snapshot per day, in order', () => {
    const later = { ...mon, at: '2026-12-21T21:00' };
    const h = keep(keep(keep([], tue), mon), later);
    expect(h.map((s) => s.at)).toEqual(['2026-12-21T21:00', '2026-12-22T19:00']);
    expect(before(h, '2026-12-22')?.day).toBe('2026-12-21');
    expect(before(h, '2026-12-21')).toBeNull();
  });

  it('makes a stand-in for the day before from one-day changes', () => {
    const e = estimatedBefore([row('bse', 'stock', 10, 94_000, -6_000)], '2026-12-22T19:00');
    expect(e).toMatchObject({ day: '2026-12-21', estimated: true, lines: [{ value: 100_000 }] });
  });

  it('splits price moves from buying and selling', () => {
    const c = compare(mon, tue);
    const by = Object.fromEntries(c.changes.map((x) => [x.id, x]));
    expect(by.bse).toMatchObject({ why: 'price', change: -6_000, priceEffect: -6_000 });
    expect(by.bse!.pricePct).toBeCloseTo(-6);
    // 100 units at 5,000 became 120 at 5,050: price added 5,000, the rest was bought.
    expect(by.nifty).toMatchObject({ why: 'bought', unitsChange: 20, priceEffect: 5_000, change: 106_000 });
    expect(by.new).toMatchObject({ why: 'new', pricePct: null });
    expect(c.totals[0]).toMatchObject({ currency: 'INR', then: 800_000, now: 907_000, priceEffect: 1_000, stocks: { now: 705_000, then: 600_000 }, funds: { now: 202_000, then: 200_000 } });
    expect(c.totals[0]!.pct).toBeCloseTo(0.125);
    expect(compare(tue, mon).changes.find((x) => x.id === 'new')).toMatchObject({ why: 'closed', change: -5_000 });
  });

  it('flags what needs a look and what dipped in a rising trend', () => {
    const c = compare(mon, tue);
    const rising = { last: 110, sma200: 100, high52: 120, low52: 80, fromHighPct: -8, change1yPct: 20 };
    const falling = { last: 80, sma200: 100, high52: 130, low52: 78, fromHighPct: -38, change1yPct: -20 };
    expect(signals(c, [mon, tue], { bse: rising }, []).dips.map((f) => f.id)).toEqual(['bse']);
    const bad = signals(c, [mon, tue], { bse: falling }, []);
    expect(bad.dips).toEqual([]);
    expect(bad.attention[0]).toMatchObject({ id: 'bse' });
    expect(bad.attention[0]!.reasons.join(' ')).toMatch(/Fell 6\.0%.*200 day average.*38\.0% under/);
    // A core holding that dips shows as a dip even with no trend data.
    expect(signals(c, [mon, tue], {}, ['bse']).dips[0]).toMatchObject({ id: 'bse', core: true });
    // Index ETFs may be a big part of the portfolio; single shares may not.
    const big = compare(mon, snapshotOf([row('bse', 'stock', 10, 300_000), row('niftybees', 'stock', 100, 500_000)], '2026-12-22T19:00'));
    expect(signals(big, [], {}, []).attention.map((f) => f.id)).toEqual(['bse']);
  });

  it('counts a falling streak and builds the trend', () => {
    const days = [100, 99, 98, 97, 96].map((v, i): Snapshot => snapshotOf([row('bse', 'stock', 1, v * 100)], `2026-12-1${i}T19:00`));
    expect(fallingStreak(days, 'bse')).toBe(4);
    expect(trend(days, 'INR', 3).map((x) => x.value)).toEqual([9800, 9700, 9600]);
  });

  it('says what was synced recently', () => {
    const f = freshness('2026-12-22T19:00', { zerodha: '2026-12-22T13:30', groww: '2026-12-22T18:00', prices: '2026-12-22T18:50', has: { zerodha: true, groww: true, funds: true, stocks: true } });
    expect(f.map((x) => [x.key, x.fresh])).toEqual([
      ['zerodha', false],
      ['groww', true],
      ['nav', false],
      ['prices', true],
    ]);
    expect(freshness('2026-12-22T19:00', { has: { zerodha: false, groww: false, funds: false, stocks: true } }).map((x) => x.key)).toEqual(['prices']);
  });

  it('writes a message for Claude, with amounts only when asked', () => {
    const c = compare(mon, tue);
    const s = signals(c, [mon, tue], {}, ['bse']);
    const text = reportPrompt(c, s, { amounts: false });
    expect(text).toContain('- BSE (share): -6.0%');
    expect(text).toContain('I bought more');
    expect(text).toContain('core holding');
    expect(text).not.toMatch(/INR \d/);
    expect(reportPrompt(c, s, { amounts: true })).toContain('value INR 940');
  });

  it('plans the report alert on weekdays only, when there are holdings', () => {
    const plan = (hasHoldings: boolean) => routineReminders('2026-12-22T10:00', DEFAULT_NOTIFY, { hasBrokers: false, syncedToday: false, hasHoldings }).filter((r) => r.id.startsWith('invest-report'));
    expect(plan(false)).toEqual([]);
    expect(plan(true).map((r) => r.at)).toEqual(['2026-12-22T19:00', '2026-12-23T19:00', '2026-12-24T19:00', '2026-12-25T19:00', '2026-12-28T19:00']);
    expect(plan(true)[0]).toMatchObject({ link: 'tijori://invest-report' });
  });
});
