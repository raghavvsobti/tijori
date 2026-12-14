import { isEarning, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { runway } from './safe-spend';

export type Verdict = 'yes' | 'tight' | 'no';

export interface Afford {
  verdict: Verdict;
  headline: string;
  why: string;
  /** Balance once the price is paid. */
  balanceAfterMinor: number;
  /** Budget left this month after bills and this price. Null with no budgets. */
  budgetAfterMinor: number | null;
  /** The even daily share for the rest of the month after buying. Null with no budgets. */
  perDayAfterMinor: number | null;
  /** The price as days of this person's normal spending (last 30 days). Null when nothing was spent. */
  daysOfSpending: number | null;
  /** The price as hours of work, from income over the last 90 days at 176 working hours a month. Null with no income. */
  workHours: number | null;
  /** How many days sooner the balance runs out. Null when it lasts over two years either way. */
  runwayLostDays: number | null;
}

export interface AffordInput {
  priceMinor: number;
  currency: CurrencyCode;
  balanceMinor: number;
  entries: readonly Entry[];
  today: IsoDate;
  /** This month's budgets in this currency, summed. Leave out when there are none. */
  budget?: { limitMinor: number; spentMinor: number };
  /** Unpaid bills due before the month ends. */
  billsMinor: number;
  /** Days left in the month, today included. */
  daysLeft: number;
}

export const WORK_HOURS_A_MONTH = 176;

/** Income a month in one currency, averaged over the last 90 days. */
export function monthlyIncome(entries: readonly Entry[], currency: CurrencyCode, today: IsoDate): number {
  const from = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) - 90)).toISOString().slice(0, 10);
  const sum = entries.filter((e) => e.money.currency === currency && isEarning(e) && e.occurredAt.slice(0, 10) > from && e.occurredAt.slice(0, 10) <= today).reduce((s, e) => s + e.money.minor, 0);
  return Math.round(sum / 3);
}

/** "Can I afford it?": what paying this price does to the balance, the month's budget and how long the money lasts. */
export function afford(i: AffordInput): Afford {
  const balanceAfterMinor = i.balanceMinor - i.priceMinor;
  const budgetLeft = i.budget ? i.budget.limitMinor - i.budget.spentMinor - i.billsMinor : null;
  const budgetAfterMinor = budgetLeft === null ? null : budgetLeft - i.priceMinor;
  const perDayAfterMinor = budgetAfterMinor === null ? null : Math.max(0, Math.floor(budgetAfterMinor / Math.max(1, i.daysLeft)));
  const before = runway(i.balanceMinor, i.entries, i.currency, i.today);
  const after = runway(balanceAfterMinor, i.entries, i.currency, i.today);
  const perDay = before?.perDayMinor ?? runway(Number.MAX_SAFE_INTEGER / 4, i.entries, i.currency, i.today)?.perDayMinor ?? 0;
  const income = monthlyIncome(i.entries, i.currency, i.today);
  const monthOfSpending = perDay * 30;

  let verdict: Verdict = 'yes';
  let headline = 'Yes, comfortably';
  let why = 'It fits your balance and this month’s plan.';
  if (balanceAfterMinor < 0) {
    verdict = 'no';
    headline = 'Not yet';
    why = 'It costs more than you have in this currency.';
  } else if (balanceAfterMinor < i.billsMinor) {
    verdict = 'no';
    headline = 'Not this month';
    why = 'After it, the balance would not cover the bills still due this month.';
  } else if (budgetAfterMinor !== null && budgetAfterMinor < 0) {
    verdict = 'tight';
    headline = 'You have the money, not the budget';
    why = 'It takes this month over its budgets. Fine for a planned buy, a stretch for an impulse.';
  } else if (monthOfSpending > 0 && balanceAfterMinor < monthOfSpending) {
    verdict = 'tight';
    headline = 'Yes, but it leaves you thin';
    why = 'Less than a month of your normal spending would be left.';
  } else if (budgetLeft === null) {
    why = 'It fits your balance. Set a budget for a sharper answer.';
  }
  return {
    verdict,
    headline,
    why,
    balanceAfterMinor,
    budgetAfterMinor,
    perDayAfterMinor,
    daysOfSpending: perDay > 0 ? Math.round((i.priceMinor / perDay) * 10) / 10 : null,
    workHours: income > 0 ? Math.round((i.priceMinor / (income / WORK_HOURS_A_MONTH)) * 10) / 10 : null,
    runwayLostDays: before && after ? before.days - after.days : null,
  };
}

/** Hours as words: "40 minutes", "3.5 hours", "2 working days", "1.5 working months". */
export function workTime(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 8) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  if (hours < WORK_HOURS_A_MONTH) {
    const d = Math.round((hours / 8) * 10) / 10;
    return `${d} working ${d === 1 ? 'day' : 'days'}`;
  }
  const m = Math.round((hours / WORK_HOURS_A_MONTH) * 10) / 10;
  return `${m} working ${m === 1 ? 'month' : 'months'}`;
}
