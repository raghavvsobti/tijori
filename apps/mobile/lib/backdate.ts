import type { Entry } from '@tijori/core';

/** The balance anchor an entry dated `at` would fall behind: the latest Balance update or opening
 *  balance on that account dated after it. Undefined when the entry is newer than every anchor. */
export function anchorAfter(entries: readonly Entry[], accountId: string, at: string): Entry | undefined {
  return entries
    .filter((e) => e.accountId === accountId && (e.kind === 'adjustment' || e.kind === 'opening') && e.occurredAt > at)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
}

/** Adding a past entry that the typed balance already includes: shift the anchor by the opposite
 *  amount, so the history gains the entry and today's balance stays where the user set it. */
export function keepBalance(anchor: Entry, added: Entry): Entry {
  return { ...anchor, money: { ...anchor.money, minor: anchor.money.minor - added.money.minor } };
}
