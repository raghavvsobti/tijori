import { formatMoney, type Money } from '@tijori/core';
import type { Candidate } from '@tijori/capture';

/** Alert wording for a detected transaction: "AED 95.00 at ENOC 1042" or "₹501.00 from Pushkar". */
export function alertFor(c: Pick<Candidate, 'money' | 'merchant'>): { title: string; text: string } {
  const abs: Money = { ...c.money, minor: Math.abs(c.money.minor) };
  const amount = formatMoney(abs);
  const incoming = c.money.minor > 0;
  const title = c.merchant ? `${amount} ${incoming ? 'from' : 'at'} ${c.merchant}` : `${amount} ${incoming ? 'received' : 'spent'}`;
  return { title, text: 'Tap to pick a category' };
}

/** Every sender ID the background receivers should alert for: all of the user's accounts. */
export const watchedSenders = (accounts: readonly { smsSenders: string[] }[]): string[] => [...new Set(accounts.flatMap((a) => a.smsSenders))];
