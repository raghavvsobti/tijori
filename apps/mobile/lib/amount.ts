import { parseAmount, type CurrencyCode, type Money } from '@tijori/core';

/** Like core's parseAmount, but returns null for text that is not an amount instead of throwing.
 *  Empty text counts as no amount. Accepts "3,215" and "1,50,000". */
export function tryParseAmount(text: string, currency: CurrencyCode): Money | null {
  if (!text.trim()) return null;
  try {
    return parseAmount(text, currency);
  } catch {
    return null;
  }
}
