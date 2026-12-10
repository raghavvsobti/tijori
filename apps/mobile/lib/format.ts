import { formatMoney, money, type Money } from '@tijori/core';

/** The signed amount, as it reads in a ledger: "−AED 95.00", "+AED 50.00". */
export const formatSigned = (m: Money): string => formatMoney(m, { signed: true });

/** The amount on its own, with no polarity: "AED 95.00". Used where the sign is implied by
 *  context (the categorize prompt shows what you are about to log, not whether it's a debit). */
export const formatAbs = (m: Money): string => formatMoney(money(Math.abs(m.minor), m.currency));

/** The Row props for "the balance right after this entry": "Bal AED 251.14", or what a card owes. */
export function balanceLine(m: Money | undefined, card = false): { subValue?: string } {
  if (!m) return {};
  if (card) return { subValue: m.minor < 0 ? `Owed ${formatAbs(m)}` : 'Nothing owed' };
  return { subValue: `Bal ${formatMoney(m)}` };
}
