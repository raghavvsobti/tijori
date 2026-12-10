import { addDays, isSpending, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { billAmount, dueDatesBetween, paymentFor, type Bill } from './bills';

export interface SafeSpend {
  /** What can still go today without breaking the month's budgets. Never below zero. */
  todayMinor: number;
  /** The even share for each remaining day, before today's spending. */
  perDayMinor: number;
  spentTodayMinor: number;
  /** Unpaid bills due from today to the month end, held back from the budget. */
  billsMinor: number;
  /** Days left in the month, today included. */
  days: number;
  over: boolean;
}

const monthEnd = (today: IsoDate): IsoDate => {
  const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  return `${today.slice(0, 8)}${String(d).padStart(2, '0')}`;
};

/** Unpaid bills in one currency due from today to the end of the month. */
export function billsDueThisMonth(bills: readonly Bill[], currency: CurrencyCode, today: IsoDate): number {
  let sum = 0;
  for (const b of bills) {
    if (b.currency !== currency) continue;
    for (const due of dueDatesBetween(b, today, monthEnd(today))) if (!paymentFor(b, due)) sum += billAmount(b);
  }
  return sum;
}

/**
 * "Safe to spend today": the budget left for the month, less bills still to pay, shared evenly over the days left,
 * less what already went today. `limitMinor` and `spentMinor` are the month's budget totals.
 */
export function safeToSpend(limitMinor: number, spentMinor: number, spentTodayMinor: number, billsMinor: number, today: IsoDate): SafeSpend {
  const days = Number(monthEnd(today).slice(8)) - Number(today.slice(8)) + 1;
  const leftAtDawn = limitMinor - (spentMinor - spentTodayMinor) - billsMinor;
  const perDayMinor = Math.max(0, Math.floor(leftAtDawn / days));
  const todayMinor = Math.max(0, perDayMinor - spentTodayMinor);
  return { todayMinor, perDayMinor, spentTodayMinor, billsMinor, days, over: limitMinor - spentMinor - billsMinor < 0 };
}

/** Spending today in one currency. */
export const spentOn = (entries: readonly Entry[], currency: CurrencyCode, day: IsoDate): number =>
  entries.filter((e) => e.money.currency === currency && isSpending(e) && e.occurredAt.slice(0, 10) === day).reduce((s, e) => s - e.money.minor, 0);

/**
 * How long the balance lasts at the pace of the last 30 days: the date it runs out, or null when nothing was
 * spent or it lasts more than two years.
 */
export function runway(balanceMinor: number, entries: readonly Entry[], currency: CurrencyCode, today: IsoDate): { until: IsoDate; days: number; perDayMinor: number } | null {
  const from = addDays(today, -30);
  const spent = entries.filter((e) => e.money.currency === currency && isSpending(e) && e.occurredAt.slice(0, 10) > from && e.occurredAt.slice(0, 10) <= today).reduce((s, e) => s - e.money.minor, 0);
  const perDayMinor = Math.round(spent / 30);
  if (perDayMinor <= 0 || balanceMinor <= 0) return null;
  const days = Math.floor(balanceMinor / perDayMinor);
  if (days > 730) return null;
  return { until: addDays(today, days), days, perDayMinor };
}
