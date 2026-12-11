import { formatMoney, type Money } from '@tijori/core';
import type { Candidate } from '@tijori/capture';

/** Alert wording for a detected transaction: "AED 95.00 at ENOC 1042" or "₹501.00 from Pushkar". */
export function alertFor(c: Pick<Candidate, 'money' | 'merchant'>, big?: { usualMinor: number; times: number }): { title: string; text: string } {
  const abs: Money = { ...c.money, minor: Math.abs(c.money.minor) };
  const amount = formatMoney(abs);
  const incoming = c.money.minor > 0;
  const title = c.merchant ? `${amount} ${incoming ? 'from' : 'at'} ${c.merchant}` : `${amount} ${incoming ? 'received' : 'spent'}`;
  if (big) return { title, text: `${big.times} times your usual ${formatMoney({ minor: big.usualMinor, currency: c.money.currency })} here. Tap to check it.` };
  return { title, text: 'Tap to pick a category' };
}

const CASH_IN = /\bcash\s+dep|\bcash\s+credit|\bcdm\b|deposited\s+(in|by)\s+cash|\bby\s+cash\b/i;

/** The sound an alert plays: a soft chime for spending, an ATM counting notes for a cash deposit, a cash register for other money coming in.
 *  Notifier.soundFor in the Android module guesses the same from the message alone, for when the app is closed. */
export function alertSound(c: Pick<Candidate, 'money' | 'merchant'>, body = ''): 'credit' | 'cash' | 'debit' | null {
  if (c.money.minor < 0) return 'debit';
  if (c.money.minor === 0) return null;
  return CASH_IN.test(body) || CASH_IN.test(c.merchant ?? '') ? 'cash' : 'credit';
}

/** Every sender ID the background receivers should alert for: all of the user's accounts. */
export const watchedSenders = (accounts: readonly { smsSenders: string[] }[]): string[] => [...new Set(accounts.flatMap((a) => a.smsSenders))];
