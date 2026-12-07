import { addMonths, balanceOf, daysBetween, formatMoney, money, type Account, type CurrencyCode, type Entry, type IsoDate, type IsoDateTime } from '@tijori/core';
import { depositHeld, type Deposit } from './investments';

export const GOALS_KEY = 'savingsGoals';

/** One move of money into (positive) or out of (negative) a goal, in the goal's currency. */
export interface GoalMove {
  id: string;
  on: IsoDate;
  minor: number;
  note?: string;
}

/** Where the saved amount comes from, instead of the manual log. */
export type GoalLink = { kind: 'account'; id: string } | { kind: 'deposit'; id: string };

export interface Goal {
  id: string;
  name: string;
  currency: CurrencyCode;
  targetMinor: number;
  /** When the user wants to have it. Without one there is no plan or on-track check. */
  targetOn?: IsoDate;
  /** When saving started, for the on-track line. */
  startOn: IsoDate;
  link?: GoalLink;
  moves: GoalMove[];
}

const AVG_MONTH_DAYS = 30.44;

/** Net of the manual log: money added minus money taken out. */
export const loggedMinor = (g: Pick<Goal, 'moves'>): number => g.moves.reduce((s, m) => s + m.minor, 0);

/** The linked account's balance or deposit's value today, when the goal has a link that still
 *  exists in the same currency. Null otherwise, so the manual log is used. */
export function linkedMinor(g: Goal, deposits: readonly Deposit[], accountBalances: Readonly<Record<string, { minor: number; currency: CurrencyCode }>>, today: IsoDate): number | null {
  if (!g.link) return null;
  if (g.link.kind === 'deposit') {
    const d = deposits.find((x) => x.id === g.link!.id);
    return d && d.currency === g.currency ? depositHeld(d, today) : null;
  }
  const a = accountBalances[g.link.id];
  return a && a.currency === g.currency ? a.minor : null;
}

/** What the goal holds: the link's value when there is one, else the log. Never below zero. */
export const savedMinor = (g: Goal, linked: number | null = null): number => Math.max(0, linked ?? loggedMinor(g));

export function goalProgress(saved: number, target: number): { pct: number; leftMinor: number; done: boolean } {
  const done = target > 0 && saved >= target;
  const pct = target > 0 ? Math.min(100, Math.max(0, Math.floor((saved / target) * 100))) : 0;
  return { pct: done ? 100 : Math.min(pct, 99), leftMinor: Math.max(0, target - saved), done };
}

/** Months still to save, counting a part month as one. Zero when the date has passed. */
export function monthsLeft(today: IsoDate, targetOn: IsoDate): number {
  if (targetOn <= today) return 0;
  let n = Math.max(0, Math.floor(daysBetween(today, targetOn) / 31));
  while (addMonths(today, n) < targetOn) n++;
  return Math.max(1, n);
}

/** What to put in each month to reach the target by its date, rounded up to a whole unit.
 *  Null without a date. When the date has passed, the whole amount left. */
export function monthlyNeeded(g: Goal, saved: number, today: IsoDate): number | null {
  const left = Math.max(0, g.targetMinor - saved);
  if (left === 0) return 0;
  if (!g.targetOn) return null;
  const n = monthsLeft(today, g.targetOn);
  if (n === 0) return left;
  return Math.ceil(left / n / 100) * 100;
}

/** Where a straight line from nothing at the start to the target on its date says you should be today. */
export function expectedByNow(g: Goal, today: IsoDate): number | null {
  if (!g.targetOn) return null;
  const total = daysBetween(g.startOn, g.targetOn);
  if (total <= 0) return g.targetMinor;
  const done = Math.min(total, Math.max(0, daysBetween(g.startOn, today)));
  return Math.round((g.targetMinor * done) / total);
}

export type GoalStatus = { kind: 'done' } | { kind: 'on-track' } | { kind: 'behind'; byMinor: number } | { kind: 'no-date' };

/** Done, on track, or behind by how much against the straight-line plan. A shortfall under 1% of the
 *  target counts as on track. */
export function goalStatus(g: Goal, saved: number, today: IsoDate): GoalStatus {
  if (g.targetMinor > 0 && saved >= g.targetMinor) return { kind: 'done' };
  const expected = expectedByNow(g, today);
  if (expected === null) return { kind: 'no-date' };
  const short = expected - saved;
  return short > Math.max(100, g.targetMinor * 0.01) ? { kind: 'behind', byMinor: short } : { kind: 'on-track' };
}

/** When the goal fills at the pace so far (saved since the start date, per month). Null when nothing
 *  has gone in yet. Today when it is already done. */
export function projectedCompletion(g: Goal, saved: number, today: IsoDate): IsoDate | null {
  if (g.targetMinor > 0 && saved >= g.targetMinor) return today;
  if (saved <= 0) return null;
  const elapsed = Math.max(1, daysBetween(g.startOn, today) / AVG_MONTH_DAYS);
  const pace = saved / elapsed;
  return addMonths(today, Math.ceil((g.targetMinor - saved) / pace));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2028-03-15" as "Mar 2028". */
export const monthYear = (d: IsoDate): string => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

export interface GoalView {
  saved: number;
  pct: number;
  leftMinor: number;
  status: GoalStatus;
  monthly: number | null;
  projected: IsoDate | null;
}

/** Everything a goal card shows, in one go. */
export function goalView(g: Goal, linked: number | null, today: IsoDate): GoalView {
  const saved = savedMinor(g, linked);
  const { pct, leftMinor } = goalProgress(saved, g.targetMinor);
  return { saved, pct, leftMinor, status: goalStatus(g, saved, today), monthly: monthlyNeeded(g, saved, today), projected: projectedCompletion(g, saved, today) };
}

/** Adds money to the log or takes it out. Taking out more than the log holds is capped at what it holds. */
export function addMove(g: Goal, move: GoalMove): Goal {
  const minor = move.minor < 0 ? -Math.min(-move.minor, Math.max(0, loggedMinor(g))) : move.minor;
  if (minor === 0) return g;
  return { ...g, moves: [...g.moves, { ...move, minor }].sort((a, b) => a.on.localeCompare(b.on)) };
}

/** Each account's balance by id, for goals linked to an account. */
export function accountBalances(accounts: readonly Account[], entries: readonly Entry[], asOf: IsoDateTime): Record<string, { minor: number; currency: CurrencyCode }> {
  return Object.fromEntries(accounts.map((a) => [a.id, { minor: balanceOf(a.id, a.currency, entries, asOf).minor, currency: a.currency }]));
}

/** The plan line on a goal card: "AED 5,000.00 a month to reach it by Mar 2028". */
export function planLine(g: Goal, v: GoalView, today: IsoDate): string {
  const fmt = (m: number) => formatMoney(money(m, g.currency));
  if (v.status.kind === 'done') return 'You reached this goal';
  if (!g.targetOn) return v.projected ? `At this pace you get there by ${monthYear(v.projected)}` : 'Add a target date to get a monthly plan';
  if (g.targetOn <= today) return `${fmt(v.leftMinor)} to go. The date has passed`;
  return `${fmt(v.monthly ?? 0)} a month to reach it by ${monthYear(g.targetOn)}`;
}
