import { addDays, addMonths, daysInMonth, type Account, type Entry, type IsoDate } from '@tijori/core';
import type { Reminder } from './investments';
import { shortDate } from './bills';

export const CARD_SETTINGS_KEY = 'cardSettings';

/** What a card account doesn't hold itself. Days are 1 to 31 and clamp to short months. */
export interface CardSetting {
  limitMinor?: number;
  statementDay?: number;
  dueDay?: number;
  /** Minimum due on the last statement, when the user knows it. */
  minDueMinor?: number;
  /** The card's colour and pattern on the Cards screen (see card-look.ts). */
  color?: string;
  pattern?: string;
}
export type CardSettings = Record<string, CardSetting>;

/** The date in `ym` ('YYYY-MM') with that day of month, clamped to the month's length. */
const onDay = (ym: string, day: number): IsoDate => {
  const max = daysInMonth(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)));
  return `${ym}-${String(Math.min(Math.max(1, Math.round(day)), max)).padStart(2, '0')}`;
};
const monthOf = (d: IsoDate) => d.slice(0, 7);
const shift = (ym: string, n: number) => addMonths(`${ym}-01`, n).slice(0, 7);

export interface CycleWindow {
  /** First day of the cycle, inclusive. */
  start: IsoDate;
  /** Statement day that closes it, inclusive. */
  end: IsoDate;
}

/** The billing cycle today falls in: from the day after the last statement to the next statement day.
 *  Without a statement day, the calendar month. */
export function cycleWindow(statementDay: number | undefined, today: IsoDate): CycleWindow {
  const ym = monthOf(today);
  if (!statementDay) return { start: `${ym}-01`, end: onDay(ym, 31) };
  const thisMonth = onDay(ym, statementDay);
  const end = thisMonth >= today ? thisMonth : onDay(shift(ym, 1), statementDay);
  const lastStatement = onDay(shift(monthOf(end), -1), statementDay);
  return { start: addDays(lastStatement, 1), end };
}

const inWindow = (e: Entry, w: CycleWindow) => {
  const d = e.occurredAt.slice(0, 10);
  return d >= w.start && d <= w.end;
};

/** This cycle's card entries, newest first. Opening balances and balance updates are left out. */
export function cycleEntries(entries: readonly Entry[], accountId: string, w: CycleWindow): Entry[] {
  return entries.filter((e) => e.accountId === accountId && e.kind !== 'opening' && e.kind !== 'adjustment' && inWindow(e, w)).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

/** Spend in the cycle, positive minor units: expenses less refunds. Payments to the card don't count. */
export function cycleSpend(entries: readonly Entry[], accountId: string, w: CycleWindow): number {
  let total = 0;
  for (const e of cycleEntries(entries, accountId, w)) {
    if (e.kind === 'expense') total -= e.money.minor;
    else if (e.kind === 'refund') total -= e.money.minor;
  }
  return Math.max(0, total);
}

/** A card's balance is negative while money is owed. */
export const outstandingOf = (balanceMinor: number): number => Math.max(0, -balanceMinor);

export interface Utilisation {
  pct: number;
  availableMinor: number;
}

/** Share of the limit used and what's left. Null without a limit. */
export function utilisation(outstandingMinor: number, limitMinor: number | undefined): Utilisation | null {
  if (!limitMinor || limitMinor <= 0) return null;
  return { pct: Math.round((Math.max(0, outstandingMinor) / limitMinor) * 100), availableMinor: Math.max(0, limitMinor - outstandingMinor) };
}

/** First date after `after` (exclusive) that falls on `day`. */
const firstDayAfter = (after: IsoDate, day: number): IsoDate => {
  const same = onDay(monthOf(after), day);
  return same > after ? same : onDay(shift(monthOf(after), 1), day);
};

/** The payment due date to show: the one for the last statement while it's still ahead, else the one
 *  after the next statement. Without a statement day, the next due day on or after today. */
export function cardDueDate(s: CardSetting, today: IsoDate): IsoDate | null {
  if (!s.dueDay) return null;
  if (!s.statementDay) return firstDayAfter(addDays(today, -1), s.dueDay);
  const w = cycleWindow(s.statementDay, today);
  const forLast = firstDayAfter(addDays(w.start, -1), s.dueDay);
  return forLast >= today ? forLast : firstDayAfter(w.end, s.dueDay);
}

export const isCard = (a: Account): boolean => a.kind === 'card';
export const cardName = (a: Account): string => (a.last4 ? `${a.institution} ••${a.last4}` : a.institution);

/** Phone reminders for each card's payment due date: 3 days before and on the day, at 9am. Only future ones. */
export function cardReminders(accounts: readonly Account[], settings: CardSettings, now: string): Reminder[] {
  const today = now.slice(0, 10);
  const out: Reminder[] = [];
  for (const a of accounts.filter(isCard)) {
    const s = settings[a.id];
    const due = s ? cardDueDate(s, today) : null;
    if (!due) continue;
    const name = cardName(a);
    out.push({ id: `card-${a.id}-early`, at: `${addDays(due, -3)}T09:00`, title: 'Card bill due in 3 days', text: `Pay your ${name} card by ${shortDate(due)}.` });
    out.push({ id: `card-${a.id}-day`, at: `${due}T09:00`, title: 'Card bill due today', text: `Pay your ${name} card today to avoid interest.` });
  }
  return out.filter((r) => r.at > now).sort((a, b) => a.at.localeCompare(b.at));
}
