import type { CurrencyCode } from '@tijori/core';

/**
 * Investment guidance, worked out on the phone from prices alone: trend, momentum and how far each
 * holding sits from its high, plus how the portfolio is spread. It is a rules check, not advice.
 * The deeper read (company results, news, valuation, IPOs) happens in the user's own Claude chat,
 * from the prompt that guidancePrompt() writes.
 */

export interface Technicals {
  last: number;
  sma50?: number;
  sma200?: number;
  /** Wilder's 14-day RSI. */
  rsi14?: number;
  high52: number;
  low52: number;
  /** Percent from the 52-week high (0 or below). */
  fromHighPct: number;
  /** Change over about three months and one year, in percent. */
  change3mPct?: number;
  change1yPct?: number;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (now: number, then: number) => ((now - then) / then) * 100;

/** Wilder's RSI over the last `n` changes. Undefined with too few prices. */
export function rsi(closes: number[], n = 14): number | undefined {
  if (closes.length < n + 1) return undefined;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Daily closes, oldest first, about a year of them. Null with under a month of prices. */
export function technicals(closes: number[]): Technicals | null {
  const c = closes.filter((x) => Number.isFinite(x) && x > 0);
  if (c.length < 20) return null;
  const last = c[c.length - 1]!;
  const year = c.slice(-252);
  const high52 = Math.max(...year);
  const low52 = Math.min(...year);
  const r = rsi(c);
  return {
    last,
    ...(c.length >= 50 ? { sma50: avg(c.slice(-50)) } : {}),
    ...(c.length >= 200 ? { sma200: avg(c.slice(-200)) } : {}),
    ...(r !== undefined ? { rsi14: r } : {}),
    high52,
    low52,
    fromHighPct: pct(last, high52),
    ...(c.length >= 64 ? { change3mPct: pct(last, c[c.length - 64]!) } : {}),
    ...(c.length >= 240 ? { change1yPct: pct(last, c[0]!) } : {}),
  };
}

export type Verdict = 'strong' | 'watch' | 'weak';

/** Plain words for each verdict, used on screen and in the prompt. */
export const VERDICT_WORD: Record<Verdict, string> = { strong: 'Rising', watch: 'Mixed', weak: 'Falling' };

export interface HoldingInput {
  id: string;
  kind: 'stock' | 'fund';
  name: string;
  /** Exchange symbol for shares, scheme name for funds. */
  symbol?: string;
  currency: CurrencyCode;
  valueMinor: number;
  investedMinor: number;
}

export interface HoldingCheck extends HoldingInput {
  gainPct: number;
  /** Share of all holdings in the same currency, in percent. */
  weightPct: number;
  tech: Technicals | null;
  verdict: Verdict;
  /** Plain reasons, strongest first. */
  reasons: string[];
}

const round = (n: number) => Math.round(n);

/** Scores one holding from its trend, momentum, distance from the high, gain and weight. */
export function judge(h: HoldingInput, tech: Technicals | null, weightPct: number): HoldingCheck {
  const gainPct = h.investedMinor > 0 ? pct(h.valueMinor, h.investedMinor) : 0;
  const plus: string[] = [];
  const minus: string[] = [];
  const note: string[] = [];
  let score = 0;
  if (tech) {
    if (tech.sma200 !== undefined) {
      if (tech.last > tech.sma200) {
        score += 1;
        plus.push('Price is above its average price of the last 200 days. The long-term trend is up.');
      } else {
        score -= 1;
        minus.push('Price is below its average price of the last 200 days. The long-term trend is down.');
      }
    }
    if (tech.sma50 !== undefined && tech.sma200 !== undefined) {
      if (tech.sma50 > tech.sma200) {
        score += 0.5;
        plus.push('The recent trend is stronger than the long-term trend.');
      } else {
        score -= 0.5;
        minus.push('The recent trend is weaker than the long-term trend.');
      }
    } else if (tech.sma50 !== undefined && tech.sma200 === undefined) {
      if (tech.last > tech.sma50) {
        score += 0.5;
        plus.push('Price is above its average price of the last 50 days.');
      } else {
        score -= 0.5;
        minus.push('Price is below its average price of the last 50 days.');
      }
    }
    if (tech.rsi14 !== undefined) {
      if (tech.rsi14 >= 70) {
        score -= 0.5;
        note.push(`Price went up fast lately (RSI ${round(tech.rsi14)}). It often drops a little after this.`);
      } else if (tech.rsi14 <= 30) {
        note.push(`Price fell fast lately (RSI ${round(tech.rsi14)}). It often bounces back a little after this.`);
      }
    }
    if (tech.fromHighPct <= -30) {
      score -= 1;
      minus.push(`${round(-tech.fromHighPct)}% below its highest price this year.`);
    } else if (tech.fromHighPct >= -5) {
      score += 0.5;
      plus.push('Close to its highest price this year.');
    }
    if (tech.change1yPct !== undefined) (tech.change1yPct >= 0 ? plus : minus).push(`${tech.change1yPct >= 0 ? 'Up' : 'Down'} ${round(Math.abs(tech.change1yPct))}% in the last year.`);
  } else {
    note.push('No price history found, so no trend check.');
  }
  if (h.investedMinor > 0 && gainPct <= -20) {
    score -= 0.5;
    minus.push(`You are down ${round(-gainPct)}% on what you paid.`);
  }
  if (gainPct >= 50 && tech?.rsi14 !== undefined && tech.rsi14 >= 70) note.push(`You are up ${round(gainPct)}% and the price rose fast lately. A good time to think about selling a part to lock in profit.`);
  if (weightPct >= 25 && h.kind === 'stock') note.push(`${round(weightPct)}% of your ${h.currency} money is in this one share.`);
  const verdict: Verdict = !tech ? 'watch' : score >= 1.5 ? 'strong' : score <= -1 ? 'weak' : 'watch';
  const reasons = verdict === 'weak' ? [...minus, ...note, ...plus] : verdict === 'strong' ? [...plus, ...note, ...minus] : [...note, ...minus, ...plus];
  return { ...h, gainPct, weightPct, tech, verdict, reasons };
}

/** Checks every holding. Weights are within each currency, so rupees and dollars are not mixed. */
export function checkAll(items: HoldingInput[], techs: Record<string, Technicals | null>): HoldingCheck[] {
  const totals = new Map<CurrencyCode, number>();
  for (const h of items) totals.set(h.currency, (totals.get(h.currency) ?? 0) + Math.max(h.valueMinor, 0));
  const order: Record<Verdict, number> = { weak: 0, watch: 1, strong: 2 };
  return items
    .map((h) => {
      const total = totals.get(h.currency) ?? 0;
      return judge(h, techs[h.id] ?? null, total > 0 ? (h.valueMinor / total) * 100 : 0);
    })
    .sort((a, b) => order[a.verdict] - order[b.verdict] || b.weightPct - a.weightPct);
}

export interface Health {
  currency: CurrencyCode;
  totalMinor: number;
  investedMinor: number;
  gainPct: number;
  /** Market-linked (shares and funds) against fixed (FDs and RDs), in percent. */
  equityPct: number;
  fixedMinor: number;
  top: { name: string; weightPct: number } | null;
  top3Pct: number;
  shares: number;
  funds: number;
  losers: number;
  /** Plain notes on the spread, worst first. */
  notes: string[];
}

/** How each currency's portfolio is spread. Fixed is the FD and RD money in that currency. */
export function health(checks: HoldingCheck[], fixedByCurrency: Partial<Record<CurrencyCode, number>> = {}): Health[] {
  const currencies = [...new Set(checks.map((c) => c.currency))];
  return currencies.map((currency) => {
    const mine = checks.filter((c) => c.currency === currency).sort((a, b) => b.weightPct - a.weightPct);
    const totalMinor = mine.reduce((a, c) => a + c.valueMinor, 0);
    const investedMinor = mine.reduce((a, c) => a + c.investedMinor, 0);
    const fixedMinor = fixedByCurrency[currency] ?? 0;
    const equityPct = totalMinor + fixedMinor > 0 ? (totalMinor / (totalMinor + fixedMinor)) * 100 : 0;
    const top = mine[0] ? { name: mine[0].name, weightPct: mine[0].weightPct } : null;
    const top3Pct = mine.slice(0, 3).reduce((a, c) => a + c.weightPct, 0);
    const shares = mine.filter((c) => c.kind === 'stock').length;
    const funds = mine.filter((c) => c.kind === 'fund').length;
    const losers = mine.filter((c) => c.investedMinor > 0 && c.valueMinor < c.investedMinor).length;
    const weak = mine.filter((c) => c.verdict === 'weak').length;
    const notes: string[] = [];
    if (mine.length === 1 && top) notes.push(`All of this is in one ${mine[0]!.kind === 'stock' ? 'share' : 'fund'}, ${top.name}. If it falls, everything here falls.`);
    if (top && top.weightPct >= 25 && mine.length > 1) notes.push(`${top.name} is ${round(top.weightPct)}% of your money here. If it falls, your whole portfolio falls.`);
    if (mine.length >= 4 && top3Pct >= 60) notes.push(`Your top 3 holdings are ${round(top3Pct)}% of your money here.`);
    if (shares >= 15) notes.push(`You hold ${shares} different shares. That is a lot to follow, and the small ones barely change your total.`);
    if (weak) notes.push(`${weak} holding${weak === 1 ? ' is' : 's are'} falling.`);
    if (fixedMinor > 0 && equityPct >= 90) notes.push(`${round(equityPct)}% is in shares and funds, and very little in FDs. Big market drops will hit you hard.`);
    if (fixedMinor > 0 && equityPct <= 20) notes.push(`Only ${round(equityPct)}% is in shares and funds. FDs often grow slower than prices go up, after tax.`);
    if (!notes.length) notes.push('Your money is well spread. No single holding is too big.');
    return { currency, totalMinor, investedMinor, gainPct: investedMinor > 0 ? pct(totalMinor, investedMinor) : 0, equityPct, fixedMinor, top, top3Pct, shares, funds, losers, notes };
  });
}

const fx = (n: number | undefined, d = 1) => (n === undefined ? 'n/a' : n.toFixed(d));
const money = (minor: number) => (minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });

export interface PromptOptions {
  /** Today, YYYY-MM-DD. */
  today: string;
  /** Show rupee and dollar amounts, not just weights. */
  amounts: boolean;
  /** Where the user lives and pays tax, for tax-aware ideas. */
  residence?: string;
  /** Markets the user holds, such as "India (NSE and BSE)". */
  markets?: string[];
}

/** A full prompt for the user's own Claude chat: holdings, the phone's checks, and what to analyse. */
export function guidancePrompt(checks: HoldingCheck[], healths: Health[], o: PromptOptions): string {
  const lines: string[] = [];
  lines.push(`You are my investment research analyst. Today is ${o.today}. Review my portfolio below and give me a clear, honest read.`);
  lines.push('');
  lines.push(
    'Before you answer, use web search for each holding: the latest share price or NAV, last two quarterly results, valuation (P/E, P/B against the sector and its own 5-year range), debt, promoter holding and pledges, recent news, and analyst targets. For funds: rolling returns against the benchmark and category, expense ratio, fund manager changes and portfolio overlap with my other funds. Say the date of the data you use. If you cannot find something, say so; do not guess.',
  );
  lines.push('');
  lines.push('My holdings (weights are within each currency; the trend columns come from my app, from about a year of daily prices):');
  lines.push('');
  const head = o.amounts ? '| Holding | Type | Weight | Value | Invested | Gain | Trend check | RSI | From 52w high | 1y |' : '| Holding | Type | Weight | Gain | Trend check | RSI | From 52w high | 1y |';
  lines.push(head);
  lines.push(head.replace(/[^|]+/g, ' --- '));
  for (const c of checks) {
    const t = c.tech;
    const name = c.symbol && c.symbol !== c.name ? `${c.name} (${c.symbol})` : c.name;
    const cells = [name, c.kind === 'stock' ? 'Share' : 'Fund', `${fx(c.weightPct)}% of ${c.currency}`];
    if (o.amounts) cells.push(`${c.currency} ${money(c.valueMinor)}`, c.investedMinor ? `${c.currency} ${money(c.investedMinor)}` : 'n/a');
    cells.push(c.investedMinor ? `${fx(c.gainPct)}%` : 'n/a', VERDICT_WORD[c.verdict], fx(t?.rsi14, 0), t ? `${fx(t.fromHighPct)}%` : 'n/a', t?.change1yPct !== undefined ? `${fx(t.change1yPct)}%` : 'n/a');
    lines.push(`| ${cells.join(' | ')} |`);
  }
  lines.push('');
  for (const h of healths) {
    lines.push(
      `${h.currency} portfolio: ${h.shares} shares, ${h.funds} funds${o.amounts ? `, worth ${h.currency} ${money(h.totalMinor)}` : ''}, ${fx(h.gainPct)}% overall gain${h.fixedMinor ? `, ${fx(h.equityPct, 0)}% market-linked against fixed deposits` : ''}.`,
    );
    for (const n of h.notes) lines.push(`- ${n}`);
  }
  if (o.markets?.length) lines.push(`\nI invest in ${o.markets.join(', ')}.`);
  if (o.residence) lines.push(`\nI live in ${o.residence}. Keep tax in mind (capital gains, holding periods, any NRI rules) when you suggest selling.`);
  lines.push('');
  lines.push('Give me:');
  lines.push("1. For each holding: Buy more, Keep, Sell some, or Sell all, with a confidence (high, medium, low) and 2 to 3 lines why, covering both fundamentals and the chart. Flag where my app's trend check is wrong.");
  lines.push('2. The 3 best candidates to add money to right now, and the 3 best to sell or trim, ranked.');
  lines.push('3. Portfolio fixes: concentration, sector tilt, overlap between funds, too many small positions, the share of fixed deposits.');
  lines.push('4. New ideas: up to 5 listed shares or funds worth researching that fill a gap in my portfolio, with the reason and the main risk of each.');
  lines.push(
    '5. IPOs: open and upcoming IPOs in the markets I invest in. For each: price band, dates, issue size, grey market premium, subscription so far, valuation against listed peers, and whether it suits a listing-gain or long-term view.',
  );
  lines.push('6. What to watch in the next month: results dates, events, levels where your view changes.');
  lines.push('');
  lines.push(
    'Write in very simple English, like you are talking to a friend who is new to investing. Explain any finance word the first time you use it. Keep it practical. Use tables where they help. End with the 3 actions you would take first. I make my own decisions; treat this as research, not a recommendation I must follow.',
  );
  return lines.join('\n');
}

/** A shorter prompt about new listings only. */
export function ipoPrompt(markets: string[], today: string): string {
  const where = markets.length ? markets.join(', ') : 'India';
  return [
    `Today is ${today}. Use web search and give me the current IPO and new-listing picture in ${where}.`,
    '',
    '1. Open IPOs now: price band, dates, lot size, issue size, fresh issue against offer for sale, grey market premium, subscription by category so far.',
    '2. Upcoming IPOs in the next 4 weeks with the same details where known.',
    '3. Listed in the last 30 days: issue price, listing price, price today.',
    '4. For each open or upcoming one: business, revenue and profit trend, debt, valuation against listed peers, red flags in the offer document, and your view: apply for listing gains, apply for the long term, or skip. Give a confidence.',
    '',
    'Say the date of each number. If something is not public yet, say so. Write in very simple English and explain any finance word the first time you use it. This is research for my own decision.',
  ].join('\n');
}

/** Price checks of the day, kept while the app runs so reopening AI guidance or exporting does not fetch again. */
let dayChecks: { day: string; techs: Record<string, Technicals | null> } | null = null;
export const todaysTechs = (day: string): Record<string, Technicals | null> | null => (dayChecks?.day === day ? dayChecks.techs : null);
export const keepTechs = (day: string, techs: Record<string, Technicals | null>): void => void (dayChecks = { day, techs });
