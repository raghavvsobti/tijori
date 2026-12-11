import { addDays, isSpending, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';

/** The last two weeks at a glance, for the strip on Home: which days were quiet, which were fine, which ran over. */
export type DayMark = 'none' | 'under' | 'over';

export interface StripDay {
  key: IsoDate;
  spentMinor: number;
  mark: DayMark;
  today: boolean;
}

export interface Strip {
  days: StripDay[];
  /** What a day may cost before it counts as over. */
  capMinor: number;
  /** Days in a row, ending today, that stayed at or under the cap. */
  streak: number;
  /** Days in the strip with no spending at all. */
  quiet: number;
}

/**
 * Marks each of the last `count` days. The cap is the budget's daily amount when there is one. Without a budget it is
 * one and a half times the middle spending day of the window, so only days that stand out count as over.
 * Null when nothing was spent in the window: there is nothing to show.
 */
export function dayStrip(entries: readonly Entry[], currency: CurrencyCode, today: IsoDate, perDayMinor: number | null, count = 14): Strip | null {
  const start = addDays(today, -(count - 1));
  const byDay = new Map<string, number>();
  for (const e of entries) {
    if (e.money.currency !== currency || !isSpending(e)) continue;
    const day = e.occurredAt.slice(0, 10);
    if (day < start || day > today) continue;
    byDay.set(day, (byDay.get(day) ?? 0) - e.money.minor);
  }
  const spent = [...byDay.values()].filter((v) => v > 0).sort((a, b) => a - b);
  if (spent.length === 0) return null;
  const middle = spent[Math.floor((spent.length - 1) / 2)]!;
  const capMinor = perDayMinor && perDayMinor > 0 ? perDayMinor : Math.round(middle * 1.5);
  const days: StripDay[] = [];
  for (let i = 0; i < count; i++) {
    const key = addDays(start, i);
    const spentMinor = Math.max(0, byDay.get(key) ?? 0);
    days.push({ key, spentMinor, mark: spentMinor === 0 ? 'none' : spentMinor > capMinor ? 'over' : 'under', today: key === today });
  }
  let streak = 0;
  for (let i = days.length - 1; i >= 0 && days[i]!.mark !== 'over'; i--) streak++;
  return { days, capMinor, streak, quiet: days.filter((d) => d.mark === 'none').length };
}

/** The line under the strip. */
export function streakLine(s: Strip): string {
  if (s.streak >= s.days.length) return `All ${s.days.length} days inside your daily amount.`;
  if (s.streak === 0) return 'Today went over. A quiet day tomorrow starts a new run.';
  return `${s.streak} day${s.streak === 1 ? '' : 's'} in a row inside your daily amount.`;
}
