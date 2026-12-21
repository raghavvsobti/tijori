import { findSplitHabit, suggestAutoSplit, type AutoSplitGroup, type AutoSplitInput, type AutoSplitSuggestion, type HabitQuery, type SplitHabit, type SplitHistoryItem } from '@tijori/core';
import { linkKey, type SplitState } from './model';
import { groupView } from './views';

/** Smart split memory and auto split from SMS, over this phone's SplitMoney data. */

/** Your past split bills, as the habit finder reads them. Only groups where you know who you are. */
export function splitHistory(s: SplitState): SplitHistoryItem[] {
  const out: SplitHistoryItem[] = [];
  for (const g of Object.values(s.groups)) {
    if (!g.me) continue;
    for (const e of Object.values(g.expenses)) {
      if (!(g.me in e.shares) && !(g.me in e.paid)) continue;
      out.push({
        groupId: g.group.id,
        memberIds: Object.keys(e.shares).filter((m) => e.shares[m]! > 0),
        splitType: e.split.type,
        at: e.at,
        ...(e.merchant || e.title ? { merchant: e.merchant || e.title } : {}),
        ...(e.categoryId ? { categoryId: e.categoryId } : {}),
      });
    }
  }
  return out;
}

const groupName = (s: SplitState) => (id: string) => groupView(s, id)?.name ?? '';

/** How you usually split at this shop or in this category, to fill a new bill. Null when there is no habit. */
export function habitFor(s: SplitState, q: HabitQuery, categoryName?: (id: string) => string): SplitHabit | null {
  return findSplitHabit(q, splitHistory(s), { group: groupName(s), ...(categoryName ? { category: categoryName } : {}) });
}

export interface AutoSuggestion extends AutoSplitSuggestion {
  /** For a one-to-one group: the friend, so the screen can say "Split with Ali?". */
  friendIds?: string[];
}

/**
 * For a new card spend (a saved Entry or an SMS candidate): should it be split, and how?
 * Null for one-off shops, income and small spends. `pastMerchants` are shops of earlier spends, split or not.
 */
export function autoSplitFor(s: SplitState, input: AutoSplitInput, opts: { pastMerchants?: readonly (string | undefined)[]; categoryName?: (id: string) => string; minConfidence?: number } = {}): AutoSuggestion | null {
  const groups: AutoSplitGroup[] = Object.values(s.groups)
    .filter((g) => g.me)
    .map((g) => {
      const v = groupView(s, g.group.id)!;
      return {
        id: v.id,
        name: v.name,
        kind: v.kind,
        memberIds: v.members.filter((m) => !m.removed).map((m) => m.id),
        ...(v.startsOn ? { startsOn: v.startsOn } : {}),
        ...(v.endsOn ? { endsOn: v.endsOn } : {}),
        ...(v.archived ? { archived: true } : {}),
      };
    });
  const hit = suggestAutoSplit(input, {
    history: splitHistory(s),
    groups,
    ...(opts.pastMerchants ? { pastMerchants: opts.pastMerchants } : {}),
    ...(opts.categoryName ? { categoryName: opts.categoryName } : {}),
    ...(opts.minConfidence !== undefined ? { minConfidence: opts.minConfidence } : {}),
  });
  if (!hit) return null;
  const g = s.groups[hit.groupId]!;
  if (g.group.kind !== 'direct') return hit;
  const friendIds = hit.memberIds
    .filter((m) => m !== g.me)
    .map((m) => s.links[linkKey(g.group.id, m)])
    .filter((f): f is string => !!f);
  return { ...hit, friendIds };
}
