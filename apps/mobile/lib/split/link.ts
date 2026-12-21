import type { CurrencyCode, Entry } from '@tijori/core';

/**
 * Ledger entries that could be the payment you are recording: money out when you paid, money in when you got paid.
 * Same currency, the last 90 days, closest amount first. Opening balances and balance updates are left out.
 */
export function ledgerMatches(entries: readonly Entry[], opts: { currency: CurrencyCode; amountMinor: number; iPaid: boolean; today: string; max?: number }): Entry[] {
  const from = new Date(`${opts.today}T12:00:00`);
  from.setDate(from.getDate() - 90);
  const floor = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  const skip = new Set(['opening', 'adjustment']);
  return entries
    .filter((e) => !skip.has(e.kind) && e.money.currency === opts.currency && (opts.iPaid ? e.money.minor < 0 : e.money.minor > 0) && e.occurredAt.slice(0, 10) >= floor && e.occurredAt.slice(0, 10) <= opts.today)
    .sort((a, b) => Math.abs(Math.abs(a.money.minor) - opts.amountMinor) - Math.abs(Math.abs(b.money.minor) - opts.amountMinor) || b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, opts.max ?? 5);
}
