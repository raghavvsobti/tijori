import { addDays, isSpending, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import type { Budget } from './persisted';
import { budgetRows } from './plans';
import { dayStrip } from './streak';

/** The Tijori Score: one number from 0 to 100 for how money is going in one currency, with the reason for each part. */

export type PartId = 'saving' | 'budgets' | 'steady' | 'cushion';

export interface ScorePart {
  id: PartId;
  title: string;
  /** Points won out of 25. Null when there is not enough on record to judge this part. */
  points: number | null;
  /** What the number is made of, in plain words. */
  line: string;
  /** One thing to do next. Empty when the part is full. */
  tip: string;
}

export interface Score {
  /** 0 to 100, from the parts that could be judged. Null when none could. */
  value: number | null;
  grade: string;
  parts: ScorePart[];
}

export interface ScoreInput {
  entries: readonly Entry[];
  budgets: readonly Budget[];
  currency: CurrencyCode;
  /** Money in bank and cash, in minor units. */
  balanceMinor: number;
  today: IsoDate;
}

const clamp = (n: number) => Math.max(0, Math.min(25, Math.round(n)));

export function gradeOf(value: number | null): string {
  if (value === null) return 'Not enough yet';
  return value >= 85 ? 'Strong' : value >= 70 ? 'Good' : value >= 50 ? 'Fair' : value >= 30 ? 'Needs care' : 'At risk';
}

export function tijoriScore({ entries, budgets, currency, balanceMinor, today }: ScoreInput): Score {
  const from = addDays(today, -29);
  let spent = 0;
  let income = 0;
  for (const e of entries) {
    if (e.money.currency !== currency) continue;
    const day = e.occurredAt.slice(0, 10);
    if (day < from || day > today) continue;
    if (isSpending(e)) spent += -e.money.minor;
    else if (e.kind === 'income' && e.money.minor > 0) income += e.money.minor;
  }

  // Saving: keeping 20% of what came in earns full marks.
  let saving: ScorePart;
  if (income <= 0) saving = { id: 'saving', title: 'Saving', points: null, line: 'No income on record in the last 30 days.', tip: 'Log your salary once and this part starts counting.' };
  else {
    const rate = (income - spent) / income;
    const pct = Math.round(rate * 100);
    saving = {
      id: 'saving',
      title: 'Saving',
      points: clamp((rate / 0.2) * 25),
      line: rate >= 0 ? `You kept ${pct}% of what came in over 30 days.` : `You spent ${Math.abs(pct)}% more than came in over 30 days.`,
      tip: rate >= 0.2 ? '' : 'Keeping 20% of your income earns full marks here.',
    };
  }

  // Budgets: the share of budgets still inside their limit.
  const rows = budgetRows(budgets, entries, currency, new Date(`${today}T12:00:00`));
  let budget: ScorePart;
  if (rows.length === 0) budget = { id: 'budgets', title: 'Budgets', points: null, line: 'No budgets set.', tip: 'Set one budget. Tijori suggests amounts from your spending.' };
  else {
    const inside = rows.filter((r) => r.status !== 'over').length;
    const close = rows.filter((r) => r.status === 'warn').length;
    budget = {
      id: 'budgets',
      title: 'Budgets',
      points: clamp(((inside - close * 0.3) / rows.length) * 25),
      line: `${inside} of ${rows.length} budget${rows.length === 1 ? '' : 's'} inside the limit${close ? `, ${close} close to it` : ''}.`,
      tip: inside === rows.length && close === 0 ? '' : 'Slow down in the budgets that are close or over.',
    };
  }

  // Steady days: how many of the last 14 days stayed inside the daily amount.
  const strip = dayStrip(entries, currency, today, null);
  let steady: ScorePart;
  if (!strip) steady = { id: 'steady', title: 'Steady days', points: null, line: 'Nothing spent in the last 14 days.', tip: 'This part counts once spends are saved.' };
  else {
    const calm = strip.days.filter((d) => d.mark !== 'over').length;
    steady = {
      id: 'steady',
      title: 'Steady days',
      points: clamp((calm / strip.days.length) * 25),
      line: `${calm} of ${strip.days.length} days stayed near your normal day.`,
      tip: calm === strip.days.length ? '' : 'Big one-off days pull this down. Spread large buys when you can.',
    };
  }

  // Cushion: six months of spending in the bank earns full marks.
  let cushion: ScorePart;
  if (spent <= 0) cushion = { id: 'cushion', title: 'Cushion', points: null, line: 'No spending in the last 30 days to measure against.', tip: 'This part counts once spends are saved.' };
  else {
    const months = Math.max(0, balanceMinor) / spent;
    const shown = months >= 10 ? Math.round(months) : Math.round(months * 10) / 10;
    cushion = {
      id: 'cushion',
      title: 'Cushion',
      points: clamp((months / 6) * 25),
      line: `Your balance covers about ${shown} month${shown === 1 ? '' : 's'} at this pace.`,
      tip: months >= 6 ? '' : 'Six months of spending in the bank earns full marks.',
    };
  }

  const parts = [saving, budget, steady, cushion];
  const known = parts.filter((x) => x.points !== null);
  const value = known.length ? Math.round((known.reduce((s, x) => s + (x.points ?? 0), 0) / (known.length * 25)) * 100) : null;
  return { value, grade: gradeOf(value), parts };
}

export interface Milestone {
  id: string;
  title: string;
  line: string;
  done: boolean;
}

/** Small wins, each either reached or not. Reached ones come first. */
export function milestones({ entries, budgets, currency, balanceMinor, today }: ScoreInput): Milestone[] {
  const mine = entries.filter((e) => e.money.currency === currency);
  const strip = dayStrip(entries, currency, today, null);
  const rows = budgetRows(budgets, entries, currency, new Date(`${today}T12:00:00`));
  const from = addDays(today, -29);
  const spent30 = mine.filter((e) => isSpending(e) && e.occurredAt.slice(0, 10) >= from && e.occurredAt.slice(0, 10) <= today).reduce((s, e) => s - e.money.minor, 0);
  const months = spent30 > 0 ? Math.max(0, balanceMinor) / spent30 : 0;
  const sorted = mine.filter((e) => e.kind === 'expense' || e.kind === 'income');
  const list: Milestone[] = [
    { id: 'first', title: 'First entry', line: 'Save one spend or income.', done: sorted.length >= 1 },
    { id: 'fifty', title: '50 entries', line: 'A real picture needs real data.', done: sorted.length >= 50 },
    { id: 'budget', title: 'First budget', line: 'Set a monthly limit for one category.', done: rows.length >= 1 },
    { id: 'inside', title: 'Every budget inside', line: 'No budget over its limit this month.', done: rows.length >= 1 && rows.every((r) => r.status !== 'over') },
    { id: 'week', title: '7 day streak', line: 'A week with no day far above your normal day.', done: (strip?.streak ?? 0) >= 7 },
    { id: 'fortnight', title: '14 day streak', line: 'Two weeks with no day over.', done: (strip?.streak ?? 0) >= 14 },
    { id: 'quiet', title: '5 no-spend days', line: 'Five days with nothing spent, inside two weeks.', done: !!strip && strip.quiet >= 5 },
    { id: 'three', title: '3 month cushion', line: 'Balance covers three months of spending.', done: months >= 3 },
    { id: 'six', title: '6 month cushion', line: 'Balance covers six months of spending.', done: months >= 6 },
  ];
  return [...list.filter((m) => m.done), ...list.filter((m) => !m.done)];
}

export const SCORE_LOG_KEY = 'scoreLog';
/** One score a day per currency: `{ AED: { '2026-12-12': 82 } }`. */
export type ScoreLog = Record<string, Record<string, number>>;

/** Notes today's score and drops days older than 60. Returns the same object when nothing changed. */
export function logScore(log: ScoreLog, currency: string, today: IsoDate, value: number | null): ScoreLog {
  if (value === null || log[currency]?.[today] === value) return log;
  const cutoff = addDays(today, -60);
  const days = Object.fromEntries(Object.entries(log[currency] ?? {}).filter(([d]) => d >= cutoff));
  return { ...log, [currency]: { ...days, [today]: value } };
}

/** Today's score against the newest one from at least a week back. Null without such a day. */
export function weekChange(log: ScoreLog, currency: string, today: IsoDate, value: number | null): number | null {
  if (value === null) return null;
  const upTo = addDays(today, -7);
  const day = Object.keys(log[currency] ?? {})
    .filter((d) => d <= upTo)
    .sort()
    .pop();
  return day ? value - log[currency]![day]! : null;
}

export function changeText(delta: number | null): string {
  if (delta === null) return '';
  return delta === 0 ? 'Same as last week' : `${delta > 0 ? 'Up' : 'Down'} ${Math.abs(delta)} from last week`;
}
