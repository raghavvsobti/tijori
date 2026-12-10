import { addDays, daysBetween, isSpending, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { cleanMerchant } from './present';

export interface Subscription {
  key: string;
  name: string;
  currency: CurrencyCode;
  every: 'month' | 'year';
  /** The latest charge. */
  lastMinor: number;
  lastOn: IsoDate;
  /** The charge before it, to show a price change. */
  prevMinor: number;
  /** When the next charge is expected. */
  nextOn: IsoDate;
  /** What it costs a month: a yearly one is spread over 12. */
  monthlyMinor: number;
  count: number;
  /** The latest charge is more than 2% above the one before. */
  raised: boolean;
  /** The next charge is more than 10 days late: it may have been cancelled. */
  quiet: boolean;
  categoryId?: string;
}

const keyOf = (merchant: string): string =>
  merchant
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/**
 * Charges that come back on a rhythm: the same name, about the same amount, a month or a year apart.
 * Three monthly charges, or two yearly ones, make a subscription. Shops you visit at random do not qualify,
 * because their gaps are uneven.
 */
export function findSubscriptions(entries: readonly Entry[], today: IsoDate): Subscription[] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const name = cleanMerchant(e.merchant);
    if (!isSpending(e) || !name) continue;
    const k = `${e.money.currency}|${keyOf(name)}`;
    if (k.endsWith('|')) continue;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const out: Subscription[] = [];
  for (const [key, list] of groups) {
    const rows = [...list].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    if (rows.length < 2) continue;
    const gaps = rows.slice(1).map((e, i) => daysBetween(rows[i]!.occurredAt.slice(0, 10), e.occurredAt.slice(0, 10)));
    const monthly = gaps.length >= 2 && gaps.every((g) => g >= 25 && g <= 36);
    const yearly = !monthly && gaps.every((g) => g >= 350 && g <= 380);
    if (!monthly && !yearly) continue;
    const amounts = rows.map((e) => -e.money.minor);
    const mid = median(amounts);
    if (amounts.some((a) => a < mid * 0.6 || a > mid * 1.6)) continue;
    const last = rows[rows.length - 1]!;
    const lastOn = last.occurredAt.slice(0, 10);
    const lastMinor = amounts[amounts.length - 1]!;
    const prevMinor = amounts[amounts.length - 2]!;
    const nextOn = addDays(lastOn, monthly ? median(gaps) : 365);
    out.push({
      key,
      name: cleanMerchant(last.merchant)!,
      currency: last.money.currency,
      every: monthly ? 'month' : 'year',
      lastMinor,
      lastOn,
      prevMinor,
      nextOn,
      monthlyMinor: monthly ? lastMinor : Math.round(lastMinor / 12),
      count: rows.length,
      raised: lastMinor > prevMinor * 1.02,
      quiet: daysBetween(nextOn, today) > 10,
      ...(last.categoryId ? { categoryId: last.categoryId } : {}),
    });
  }
  return out.sort((a, b) => Number(a.quiet) - Number(b.quiet) || b.monthlyMinor - a.monthlyMinor);
}

/** What the live subscriptions cost a month, per currency. */
export function subscriptionTotals(subs: readonly Subscription[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of subs) if (!s.quiet) out[s.currency] = (out[s.currency] ?? 0) + s.monthlyMinor;
  return out;
}
