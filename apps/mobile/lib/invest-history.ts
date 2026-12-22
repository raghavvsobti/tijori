import { addDays, type CurrencyCode, type IsoDate } from '@tijori/core';
import type { Technicals } from './guidance';
import type { HoldingRow } from './portfolio';

/** Settings key: one snapshot of shares and funds per day. Stays on this phone. */
export const INVEST_HISTORY_KEY = 'investHistory';
/** Settings key: ids of holdings the user marked as core (good ones to watch for dips). */
export const INVEST_CORE_KEY = 'investCore';

/** How many days of snapshots to keep. */
export const KEEP_DAYS = 800;

export interface SnapLine {
  id: string;
  kind: 'stock' | 'fund';
  name: string;
  code: string;
  currency: CurrencyCode;
  units: number;
  /** Value and money put in, in minor units. */
  value: number;
  invested: number;
}

export interface Snapshot {
  day: IsoDate;
  /** Local YYYY-MM-DDTHH:mm when it was taken. */
  at: string;
  lines: SnapLine[];
  /** Worked out from yesterday's closing prices, not seen on that day. */
  estimated?: boolean;
}

const line = (r: HoldingRow, value = r.current): SnapLine => ({ id: r.id, kind: r.kind, name: r.name, code: r.code, currency: r.currency, units: r.units, value, invested: r.invested });

/** Today's holdings as a snapshot. */
export const snapshotOf = (rows: readonly HoldingRow[], at: string): Snapshot => ({ day: at.slice(0, 10), at, lines: rows.map((r) => line(r)) });

/**
 * A stand-in for the day before, from each holding's own one-day change. Used once, so the first report
 * already has something to compare with.
 */
export const estimatedBefore = (rows: readonly HoldingRow[], at: string): Snapshot => {
  const day = addDays(at.slice(0, 10), -1);
  return { day, at: `${day}T23:59`, estimated: true, lines: rows.map((r) => line(r, r.current - (r.day ?? 0))) };
};

/** Adds or replaces the day's snapshot. Keeps the list in date order and drops very old days. */
export function keep(history: readonly Snapshot[], snap: Snapshot): Snapshot[] {
  const rest = history.filter((s) => s.day !== snap.day);
  return [...rest, snap].sort((a, b) => a.day.localeCompare(b.day)).slice(-KEEP_DAYS);
}

/** The newest snapshot from before `day`. */
export const before = (history: readonly Snapshot[], day: IsoDate): Snapshot | null => [...history].reverse().find((s) => s.day < day) ?? null;

export type Why = 'price' | 'bought' | 'sold' | 'new' | 'closed';

export interface Change extends SnapLine {
  /** Value in the older snapshot. Zero for a new holding. */
  then: number;
  change: number;
  /** Change in the price of one unit, in percent. Null when it was not held before. */
  pricePct: number | null;
  unitsChange: number;
  /** Money that moved because the price moved, leaving out what was bought or sold. */
  priceEffect: number;
  why: Why;
}

export interface Totals {
  currency: CurrencyCode;
  now: number;
  then: number;
  change: number;
  pct: number;
  /** Part of the change that came from prices, not from buying or selling. */
  priceEffect: number;
  stocks: { now: number; then: number };
  funds: { now: number; then: number };
}

export interface Comparison {
  from: Snapshot;
  to: Snapshot;
  totals: Totals[];
  changes: Change[];
}

const pct = (now: number, then: number) => (then ? ((now - then) / then) * 100 : 0);

/** What changed between two snapshots, holding by holding. */
export function compare(from: Snapshot, to: Snapshot): Comparison {
  const old = new Map(from.lines.map((l) => [l.id, l]));
  const changes: Change[] = to.lines.map((l) => {
    const o = old.get(l.id);
    old.delete(l.id);
    if (!o || o.units <= 0) return { ...l, then: 0, change: l.value, pricePct: null, unitsChange: l.units, priceEffect: 0, why: 'new' };
    const pThen = o.value / o.units;
    const pNow = l.units ? l.value / l.units : pThen;
    const unitsChange = l.units - o.units;
    const moved = Math.abs(unitsChange) > Math.max(1e-6, o.units * 1e-6);
    return { ...l, then: o.value, change: l.value - o.value, pricePct: pct(pNow, pThen), unitsChange: moved ? unitsChange : 0, priceEffect: Math.round(o.units * (pNow - pThen)), why: !moved ? 'price' : unitsChange > 0 ? 'bought' : 'sold' };
  });
  for (const o of old.values()) changes.push({ ...o, units: 0, value: 0, then: o.value, change: -o.value, pricePct: null, unitsChange: -o.units, priceEffect: 0, why: 'closed' });

  const by = new Map<CurrencyCode, Totals>();
  for (const c of changes) {
    const t = by.get(c.currency) ?? { currency: c.currency, now: 0, then: 0, change: 0, pct: 0, priceEffect: 0, stocks: { now: 0, then: 0 }, funds: { now: 0, then: 0 } };
    t.now += c.value;
    t.then += c.then;
    t.priceEffect += c.priceEffect;
    const part = c.kind === 'stock' ? t.stocks : t.funds;
    part.now += c.value;
    part.then += c.then;
    by.set(c.currency, t);
  }
  const totals = [...by.values()].map((t) => ({ ...t, change: t.now - t.then, pct: pct(t.then + t.priceEffect, t.then) })).sort((a, b) => b.now - a.now);
  return { from, to, totals, changes };
}

/** How many snapshots in a row a holding's unit price has fallen, ending at the newest. */
export function fallingStreak(history: readonly Snapshot[], id: string): number {
  const prices = history
    .filter((s) => !s.estimated || history.length <= 2)
    .map((s) => s.lines.find((l) => l.id === id))
    .filter((l): l is SnapLine => !!l && l.units > 0)
    .map((l) => l.value / l.units);
  let n = 0;
  for (let i = prices.length - 1; i > 0 && prices[i]! < prices[i - 1]! * 0.9995; i--) n++;
  return n;
}

export interface Flag {
  id: string;
  name: string;
  kind: 'stock' | 'fund';
  /** Short reasons in plain words. */
  reasons: string[];
  core: boolean;
  pricePct: number | null;
}

export interface Signals {
  /** Look at these first. */
  attention: Flag[];
  /** Fell today, but the long trend is still up, or the user calls it a core holding. */
  dips: Flag[];
}

const one = (n: number) => `${Math.abs(n).toFixed(1)}%`;

/**
 * Price signals only. Tijori does not know if a company is good; it knows what the price has done.
 * `techs` come from the AI guidance check and may be missing.
 */
export function signals(c: Comparison, history: readonly Snapshot[], techs: Record<string, Technicals | null | undefined>, core: readonly string[]): Signals {
  const total = new Map(c.totals.map((t) => [t.currency, t.now]));
  const attention: Flag[] = [];
  const dips: Flag[] = [];
  for (const h of c.changes) {
    if (h.why === 'closed' || h.value <= 0) continue;
    const t = techs[h.id];
    const isCore = core.includes(h.id);
    const flag = (reasons: string[]): Flag => ({ id: h.id, name: h.kind === 'stock' ? h.code || h.name : h.name, kind: h.kind, reasons, core: isCore, pricePct: h.pricePct });
    const up = !!t?.sma200 && t.last > t.sma200 && (t.change1yPct ?? 0) > 0;
    const fell = h.pricePct !== null && h.pricePct <= -1.5;

    const bad: string[] = [];
    if (h.pricePct !== null && h.pricePct <= -4) bad.push(`Fell ${one(h.pricePct)} since the last report.`);
    const streak = fallingStreak(history, h.id);
    if (streak >= 4) bad.push(`Down ${streak} reports in a row.`);
    if (t?.sma200 && t.last < t.sma200) bad.push('Price is under its 200 day average.');
    if (t && t.fromHighPct <= -20) bad.push(`${one(t.fromHighPct)} under its high of the year.`);
    const all = total.get(h.currency) ?? 0;
    const weight = all ? (h.value / all) * 100 : 0;
    if (h.kind === 'stock' && !/BEES|ETF/i.test(h.code) && weight > 15) bad.push(`It is ${Math.round(weight)}% of your shares and funds. That is a lot in one share.`);

    if (fell && (up || isCore) && !(t?.sma200 && t.last < t.sma200)) {
      dips.push(flag([`Down ${one(h.pricePct!)} since the last report.`, up ? 'The price is still above its 200 day average and up over a year.' : 'You marked it as a core holding.']));
    } else if (bad.length) attention.push(flag(bad));
  }
  const worst = (a: Flag, b: Flag) => (a.pricePct ?? 0) - (b.pricePct ?? 0);
  return { attention: attention.sort((a, b) => b.reasons.length - a.reasons.length || worst(a, b)), dips: dips.sort(worst) };
}

/** Total value per day in one currency, oldest first, for the trend chart. */
export function trend(history: readonly Snapshot[], currency: CurrencyCode, days = 30): { day: IsoDate; value: number; estimated: boolean }[] {
  return history.slice(-days).map((s) => ({ day: s.day, value: s.lines.filter((l) => l.currency === currency).reduce((t, l) => t + l.value, 0), estimated: !!s.estimated }));
}

export interface Fresh {
  key: 'zerodha' | 'groww' | 'nav' | 'prices';
  label: string;
  /** When it last worked. */
  at?: string;
  fresh: boolean;
}

const minutes = (a: string, b: string) => (new Date(`${b}:00`).getTime() - new Date(`${a}:00`).getTime()) / 60_000;

/** Longest age, in minutes, for each source to count as synced recently. */
export const FRESH_MINUTES: Record<Fresh['key'], number> = { zerodha: 240, groww: 240, nav: 360, prices: 30 };

/** Which sources were synced recently. Brokers show only when connected. */
export function freshness(now: string, o: { zerodha?: string; groww?: string; nav?: string; prices?: string; has: { zerodha: boolean; groww: boolean; funds: boolean; stocks: boolean } }): Fresh[] {
  const item = (key: Fresh['key'], label: string, at?: string): Fresh => ({ key, label, ...(at ? { at } : {}), fresh: !!at && minutes(at, now) <= FRESH_MINUTES[key] });
  return [
    ...(o.has.zerodha ? [item('zerodha', 'Zerodha', o.zerodha)] : []),
    ...(o.has.groww ? [item('groww', 'Groww', o.groww)] : []),
    ...(o.has.funds ? [item('nav', 'Fund NAVs', o.nav)] : []),
    ...(o.has.stocks ? [item('prices', 'Share prices', o.prices)] : []),
  ];
}

const money = (minor: number, c: CurrencyCode) => `${c} ${Math.round(minor / 100).toLocaleString('en-IN')}`;
const signed = (minor: number, c: CurrencyCode) => `${minor >= 0 ? '+' : '-'}${money(Math.abs(minor), c)}`;

/** One line for the alert and the top of the report, like "INR +4,200 (0.3%) since yesterday". */
export function headline(c: Comparison): string {
  const t = c.totals[0];
  if (!t) return 'No shares or funds yet.';
  return `${signed(t.priceEffect, t.currency)} (${t.pct >= 0 ? '+' : '-'}${one(t.pct)}) from prices`;
}

/** A message to paste into Claude: what moved today and what Tijori flagged. */
export function reportPrompt(c: Comparison, s: Signals, o: { amounts: boolean }): string {
  const movers = c.changes
    .filter((x) => x.pricePct !== null && x.value > 0)
    .sort((a, b) => a.pricePct! - b.pricePct!)
    .map(
      (x) =>
        `- ${x.kind === 'stock' ? x.code : x.name} (${x.kind === 'stock' ? 'share' : 'fund'}): ${x.pricePct! >= 0 ? '+' : ''}${x.pricePct!.toFixed(1)}%${o.amounts ? `, value ${money(x.value, x.currency)}` : ''}${x.why === 'bought' ? ', I bought more' : x.why === 'sold' ? ', I sold some' : ''}`,
    );
  const list = (title: string, flags: Flag[]) => (flags.length ? [`${title}:`, ...flags.map((f) => `- ${f.name}${f.core ? ' (I call this a core holding)' : ''}: ${f.reasons.join(' ')}`), ''] : []);
  return [
    `Here is how my investments moved from ${c.from.day} to ${c.to.day}. Use web search for today's news, results and prices.`,
    '',
    ...(o.amounts
      ? c.totals.map((t) => `Total in ${t.currency}: ${money(t.now, t.currency)}, ${signed(t.priceEffect, t.currency)} from prices (${t.pct.toFixed(2)}%).`)
      : c.totals.map((t) => `Total in ${t.currency} moved ${t.pct.toFixed(2)}% from prices.`)),
    '',
    'Each holding, worst first:',
    ...movers,
    '',
    ...list('My app flagged these as needing a look (price signals only)', s.attention),
    ...list('My app says these dipped while their long trend is still up', s.dips),
    'Please answer in very simple English, with short sentences:',
    '1. Why did the biggest movers move today? Say if you could not find a reason.',
    '2. For each flagged holding: is the business still good? Check results, debt, growth and any bad news. Say Buy more, Keep, Sell some or Sell all, with one reason.',
    '3. Which dips look like a good chance to buy, and which are falling for a real reason?',
    '4. Anything I should do this week.',
    'This is for my own learning. I know it is not financial advice.',
  ].join('\n');
}
