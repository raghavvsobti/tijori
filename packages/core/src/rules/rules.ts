import type { CategoryRule, Entry } from '../ledger/types';

export interface Suggestion {
  categoryId: string | undefined;
  reason: 'rule' | 'history' | 'none';
  ruleId?: string;
}

const NOISE = new Set(['POS', 'PUR', 'TXN', 'THE']);

/** Rule match first, then the latest category used for this merchant, then nothing. */
export function suggestCategory(
  candidate: { merchant?: string; accountId: string },
  rules: readonly CategoryRule[],
  history: readonly Entry[],
): Suggestion {
  const merchant = candidate.merchant?.toUpperCase();
  if (!merchant) return { categoryId: undefined, reason: 'none' };

  const rule = rules.find(
    (r) => (!r.accountId || r.accountId === candidate.accountId) && r.keywords.some((k) => merchant.includes(k.toUpperCase())),
  );
  if (rule) return { categoryId: rule.categoryId, reason: 'rule', ruleId: rule.id };

  const last = history
    .filter((e) => e.categoryId && e.merchant?.toUpperCase() === merchant)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  if (last?.categoryId) return { categoryId: last.categoryId, reason: 'history' };

  return { categoryId: undefined, reason: 'none' };
}

/** The "Always use for …" switch: keep the first meaningful word of the merchant as the keyword. */
export function ruleFromChoice(merchant: string, categoryId: string, id: string): CategoryRule {
  const word = merchant.toUpperCase().split(/\s+/).find((w) => w.length > 2 && !NOISE.has(w)) ?? merchant.toUpperCase();
  return { id, categoryId, keywords: [word] };
}
