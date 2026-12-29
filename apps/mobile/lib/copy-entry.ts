import type { Category, Entry } from '@tijori/core';

/** A spend or income can be logged again. Transfers have two sides and refunds belong to a payment, so those cannot. */
export const canCopy = (e: Pick<Entry, 'kind' | 'transferId'>): boolean => (e.kind === 'expense' || e.kind === 'income') && !e.transferId;

/** What the New log form starts with when an entry is duplicated. The day is left out, so it starts as today. */
export function copyParams(e: Entry, categories: readonly Category[]): Record<string, string> {
  // Notes Tijori wrote about the first payment ("Charged as USD 25.00...") are not true for the next one.
  const note = e.note?.startsWith('Charged as ') ? undefined : e.note?.trim();
  return {
    kind: e.kind,
    account: e.accountId,
    amount: (Math.abs(e.money.minor) / 100).toFixed(2),
    copyOf: e.occurredAt.slice(0, 10),
    ...(e.merchant ? { merchant: e.merchant } : {}),
    ...(e.categoryId && categories.some((c) => c.id === e.categoryId && c.kind === e.kind) ? { category: e.categoryId } : {}),
    ...(note ? { about: note } : {}),
  };
}
