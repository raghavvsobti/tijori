import { money, type Money } from '../money/money';
import type { IsoDate } from '../ledger/types';
import { daysBetween } from '../ledger/time';

export const buyPrice = (shares: number, invested: Money): Money => money(Math.round(invested.minor / shares), invested.currency);

export interface HoldingValue {
  value: Money;
  gain: Money;
  gainPct: number;
}

export function holdingValue(h: { units: number; invested: Money }, price: Money): HoldingValue {
  const value = Math.round(h.units * price.minor);
  const gain = value - h.invested.minor;
  return {
    value: money(value, price.currency),
    gain: money(gain, price.currency),
    gainPct: h.invested.minor ? (gain / h.invested.minor) * 100 : 0,
  };
}

export interface CashFlow {
  date: IsoDate;
  /** Negative = money in (a purchase), positive = money out (current value or redemption). */
  amount: number;
}

/** Annualised internal rate of return. Newton–Raphson, with bisection when Newton does not converge. */
export function xirr(flows: readonly CashFlow[]): number {
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) throw new RangeError('xirr needs both inflows and outflows');
  const t0 = flows[0]!.date;
  const years = flows.map((f) => daysBetween(t0, f.date) / 365);
  const npv = (r: number) => flows.reduce((a, f, i) => a + f.amount / (1 + r) ** years[i]!, 0);
  const dnpv = (r: number) => flows.reduce((a, f, i) => a - (years[i]! * f.amount) / (1 + r) ** (years[i]! + 1), 0);

  let r = 0.1;
  for (let i = 0; i < 50; i++) {
    const v = npv(r);
    const d = dnpv(r);
    if (!Number.isFinite(v) || !Number.isFinite(d) || d === 0) break;
    const next = r - v / d;
    if (Math.abs(next - r) < 1e-10) return next;
    r = next;
  }
  let lo = -0.9999;
  let hi = 10;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}
