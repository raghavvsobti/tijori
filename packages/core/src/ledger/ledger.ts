import { money, subtract, sum, type CurrencyCode, type Money } from '../money/money';
import type { Entry, IsoDateTime } from './types';
import { daysBetween } from './time';

export function balanceOf(accountId: string, currency: CurrencyCode, entries: readonly Entry[], asOf: IsoDateTime): Money {
  return sum(
    entries.filter((e) => e.accountId === accountId && e.occurredAt <= asOf).map((e) => e.money),
    currency,
  );
}

export interface BalanceCheck {
  status: 'match' | 'drift';
  /** smsBalance − appBalance. Negative = the bank holds less than the app thinks. */
  gap: Money;
}

export function checkBalance(appBalance: Money, smsBalance: Money): BalanceCheck {
  const gap = subtract(smsBalance, appBalance);
  return { status: Math.abs(gap.minor) <= 1 ? 'match' : 'drift', gap: Math.abs(gap.minor) <= 1 ? money(0, gap.currency) : gap };
}

export interface TransferInput {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: Money;
  at: IsoDateTime;
  /** Only for a cross-currency move: the destination currency and units per 1 source unit. */
  to?: { currency: CurrencyCode; fxRate: number };
}

export interface Transfer {
  id: string;
  from: Entry;
  to: Entry;
  fxRate?: number;
}

export function makeTransfer(t: TransferInput): Transfer {
  const target = t.to ? money(Math.round(t.amount.minor * t.to.fxRate), t.to.currency) : t.amount;
  const leg = (id: string, accountId: string, m: Money): Entry => ({
    id,
    accountId,
    kind: 'transfer',
    money: m,
    occurredAt: t.at,
    source: 'manual',
    transferId: t.id,
  });
  const out: Transfer = {
    id: t.id,
    from: leg(`${t.id}_out`, t.fromAccountId, money(-t.amount.minor, t.amount.currency)),
    to: leg(`${t.id}_in`, t.toAccountId, target),
  };
  if (t.to) out.fxRate = t.to.fxRate;
  return out;
}

/**
 * Each entry's account balance right after it, like the balance column on a bank statement.
 * Entries at the same minute keep the order they were saved in.
 */
export function balancesAfter(entries: readonly Entry[]): Map<string, Money> {
  const order = entries.map((e, i) => ({ e, i })).sort((a, b) => a.e.occurredAt.localeCompare(b.e.occurredAt) || a.i - b.i);
  const run = new Map<string, number>();
  const out = new Map<string, Money>();
  for (const { e } of order) {
    const bal = (run.get(e.accountId) ?? 0) + e.money.minor;
    run.set(e.accountId, bal);
    out.set(e.id, money(bal, e.money.currency));
  }
  return out;
}

export const REFUND_WINDOW_DAYS = 60;

/** Find the purchase a refund belongs to: same merchant, refund ≤ purchase, within 60 days before. */
export function pairRefund(refund: Entry, recent: readonly Entry[]): Entry | null {
  const merchant = refund.merchant?.toUpperCase();
  if (!merchant) return null;
  const match = recent
    .filter(
      (e) =>
        e.money.minor < 0 &&
        e.money.currency === refund.money.currency &&
        e.merchant?.toUpperCase() === merchant &&
        -e.money.minor >= refund.money.minor &&
        e.occurredAt <= refund.occurredAt &&
        daysBetween(e.occurredAt.slice(0, 10), refund.occurredAt.slice(0, 10)) <= REFUND_WINDOW_DAYS,
    )
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  return match ?? null;
}
