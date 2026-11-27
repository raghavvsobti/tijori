import { allocate, money, subtract, sum, type CurrencyCode, type Money } from '../money/money';
import { isEarning, isSpending, type Entry, type IsoDate } from '../ledger/types';

export interface Period {
  from: IsoDate;
  to: IsoDate;
}

const inPeriod = (e: Entry, p: Period) => e.occurredAt.slice(0, 10) >= p.from && e.occurredAt.slice(0, 10) <= p.to;

export interface EarningsAndSavings {
  earned: Money;
  spent: Money;
  saved: Money;
  invested: Money;
  savingsRatePct: number;
}

/** Transfers, investments, openings and adjustments never count as earning or spending. */
export function earningsAndSavings(entries: readonly Entry[], currency: CurrencyCode, period: Period): EarningsAndSavings {
  const inScope = entries.filter((e) => e.money.currency === currency && inPeriod(e, period));
  const earned = sum(inScope.filter(isEarning).map((e) => e.money), currency);
  const spent = money(-sum(inScope.filter(isSpending).map((e) => e.money), currency).minor, currency);
  const invested = money(-sum(inScope.filter((e) => e.kind === 'investment').map((e) => e.money), currency).minor, currency);
  const saved = subtract(earned, spent);
  const savingsRatePct = earned.minor > 0 ? Math.max(0, Math.round((saved.minor / earned.minor) * 100)) : 0;
  return { earned, spent, saved, invested, savingsRatePct };
}

export interface CategoryShare {
  categoryId: string;
  spent: Money;
  sharePct: number;
}

export function categoryBreakdown(entries: readonly Entry[], currency: CurrencyCode, period: Period): CategoryShare[] {
  const totals = new Map<string, number>();
  for (const e of entries) {
    if (e.money.currency !== currency || !inPeriod(e, period) || !isSpending(e)) continue;
    const id = e.categoryId ?? 'uncategorized';
    totals.set(id, (totals.get(id) ?? 0) - e.money.minor);
  }
  const rows = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const all = rows.reduce((a, [, v]) => a + v, 0);
  if (!all) return [];
  // Shares via largest-remainder so they always add to exactly 100.
  const shares = allocate(money(100, currency), rows.map(([, v]) => v));
  return rows.map(([categoryId, v], i) => ({ categoryId, spent: money(v, currency), sharePct: shares[i]!.minor }));
}

/** Median spend across days that had spending. Drives calendar colours. */
export function typicalDay(daySpends: readonly Money[]): Money | null {
  const spending = daySpends.filter((m) => m.minor > 0);
  const first = spending[0];
  if (!first) return null;
  const s = spending.map((m) => m.minor).sort((a, b) => a - b);
  const mid = s.length / 2;
  const median = s.length % 2 ? s[Math.floor(mid)]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
  return money(median, first.currency);
}

export type DayLevel = 'zero' | 'low' | 'mid' | 'high';
export const LOW_FACTOR = 0.6;
export const HIGH_FACTOR = 1.6;

export function dayLevel(spend: Money, typical: Money): DayLevel {
  if (spend.minor === 0) return 'zero';
  if (spend.minor < typical.minor * LOW_FACTOR) return 'low';
  if (spend.minor < typical.minor * HIGH_FACTOR) return 'mid';
  return 'high';
}

export interface BudgetStatus {
  status: 'ok' | 'warn' | 'over';
  pct: number;
  remaining: Money;
}

export function budgetStatus(spent: Money, limit: Money): BudgetStatus {
  const pct = Math.floor((spent.minor / limit.minor) * 100);
  return { status: pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok', pct, remaining: subtract(limit, spent) };
}
