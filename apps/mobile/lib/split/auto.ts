import type { Entry } from '@tijori/core';
import type { AutoSuggestion } from './memory';
import { ME, type ExpenseInput } from './store';

export { autoSplitFor, type AutoSuggestion } from './memory';

/**
 * A new bill filled from a card spend, ready for the add-bill screen. You paid it all, and the bill is linked
 * to the entry so reports can count only your share. With a suggestion, the group, people and split type are set too
 * (amounts for exact, percent and shares start even: the person adjusts them).
 */
export function draftFromEntry(entry: Pick<Entry, 'id' | 'money' | 'merchant' | 'categoryId' | 'occurredAt' | 'note'>, suggestion?: Pick<AutoSuggestion, 'groupId' | 'memberIds' | 'splitType'> | null): ExpenseInput {
  const total = Math.abs(entry.money.minor);
  const title = entry.merchant?.trim() || entry.note?.trim() || 'Card spend';
  const members = suggestion?.memberIds.length ? suggestion.memberIds : [ME];
  const even = Object.fromEntries(members.map((m) => [m, 1]));
  const split: ExpenseInput['split'] =
    suggestion?.splitType === 'shares' ? { type: 'shares', shares: even } : suggestion?.splitType === 'percent' ? { type: 'percent', percents: Object.fromEntries(members.map((m) => [m, 100 / members.length])) } : { type: 'equal', members };
  return {
    ...(suggestion ? { groupId: suggestion.groupId } : {}),
    title,
    currency: entry.money.currency,
    totalMinor: total,
    paid: 'me',
    split,
    at: entry.occurredAt,
    entryId: entry.id,
    source: 'sms',
    ...(entry.merchant ? { merchant: entry.merchant } : {}),
    ...(entry.categoryId ? { categoryId: entry.categoryId } : {}),
  };
}
