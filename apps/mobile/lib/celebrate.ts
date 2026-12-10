import type { Entry } from '@tijori/core';

/** Settings key: confetti when money comes in. On unless switched off. */
export const CELEBRATE_KEY = 'celebrateIncome';

const minus48h = (now: string) => {
  const d = new Date(`${now}:00`);
  d.setHours(d.getHours() - 48);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

/**
 * Income that just arrived: money in (salary, interest, any income) not seen before and dated in the last two days.
 * An old income typed in by hand, or a statement import of past months, is not a reason to celebrate.
 */
export function freshIncome(entries: readonly Entry[], seen: ReadonlySet<string>, now: string): Entry[] {
  const since = minus48h(now);
  return entries.filter((e) => e.kind === 'income' && e.money.minor > 0 && !seen.has(e.id) && e.occurredAt >= since && e.occurredAt <= `${now.slice(0, 10)}T23:59`);
}

/** The biggest of them, for the "money in" note. */
export const biggest = (list: readonly Entry[]): Entry | undefined => [...list].sort((a, b) => b.money.minor - a.money.minor)[0];
