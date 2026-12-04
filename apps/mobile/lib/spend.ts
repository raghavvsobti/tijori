import { isSpending, type CurrencyCode, type Entry } from '@tijori/core';

export interface CurrencySpend {
  currency: CurrencyCode;
  rows: { categoryId: string; minor: number }[];
}

/** Categorized spending, one group per currency, biggest category first. Currencies never mix:
 *  AED, USD and INR stay in their own totals. */
export function spendByCurrency(entries: readonly Entry[]): CurrencySpend[] {
  const byCurrency = new Map<CurrencyCode, Map<string, number>>();
  for (const e of entries.filter(isSpending)) {
    if (!e.categoryId) continue;
    const spend = byCurrency.get(e.money.currency) ?? new Map<string, number>();
    spend.set(e.categoryId, (spend.get(e.categoryId) ?? 0) + Math.abs(e.money.minor));
    byCurrency.set(e.money.currency, spend);
  }
  return [...byCurrency.entries()].map(([currency, spend]) => ({
    currency,
    rows: [...spend.entries()].map(([categoryId, minor]) => ({ categoryId, minor })).sort((a, b) => b.minor - a.minor),
  }));
}
