import type { Money } from '../money/money';
import type { IsoDate, IsoDateTime } from '../ledger/types';
import { findSplitHabit, merchantKey, type HabitNames, type SplitHistoryItem } from './memory';
import type { MemberId, SplitType } from './split';

/** Categories where people often share the bill. */
export const SPLIT_FRIENDLY_CATEGORIES: readonly string[] = ['dining', 'groceries', 'fuel', 'transport', 'travel', 'entertainment'];

/** A new spend: a saved entry or an SMS candidate. Money is signed, a spend is below zero. */
export interface AutoSplitInput {
  merchant?: string;
  money: Money;
  categoryId?: string;
  occurredAt: IsoDateTime;
}

/** What auto split needs to know about each group. */
export interface AutoSplitGroup {
  id: string;
  name: string;
  kind: 'group' | 'direct';
  memberIds: MemberId[];
  /** A trip with dates: spends between them likely belong to it. */
  startsOn?: IsoDate;
  endsOn?: IsoDate;
  archived?: boolean;
}

export interface AutoSplitContext {
  history: readonly SplitHistoryItem[];
  groups: readonly AutoSplitGroup[];
  /** Past spends, split or not, to see how often you split at a shop. */
  pastMerchants?: readonly (string | undefined)[];
  categoryName?: HabitNames['category'];
  /** Below this, no suggestion. Default 0.5. */
  minConfidence?: number;
  /** Spends smaller than this (minor units) are left alone. Default 500. */
  minMinor?: number;
}

export interface AutoSplitSuggestion {
  groupId: string;
  memberIds: MemberId[];
  splitType: SplitType;
  /** Short, plain reason to show. */
  reason: string;
  /** 0 to 1. */
  confidence: number;
  basis: 'merchant' | 'category' | 'trip';
}

/**
 * Should this new spend be split, and how? Null for income, small spends, one-off shops and shops with no habit.
 * A shop you split at before wins. Else a dated trip that is on now. Else a habit for a split-friendly category.
 */
export function suggestAutoSplit(input: AutoSplitInput, ctx: AutoSplitContext): AutoSplitSuggestion | null {
  if (input.money.minor >= 0 || -input.money.minor < (ctx.minMinor ?? 500)) return null;
  const min = ctx.minConfidence ?? 0.5;
  const live = new Map(ctx.groups.filter((g) => !g.archived).map((g) => [g.id, g]));
  const history = ctx.history.filter((h) => live.has(h.groupId));
  const friendly = !!input.categoryId && SPLIT_FRIENDLY_CATEGORIES.includes(input.categoryId);
  const key = merchantKey(input.merchant);
  const seen = key && ctx.pastMerchants ? ctx.pastMerchants.filter((m) => merchantKey(m) === key).length : undefined;
  const names: HabitNames = { group: (id) => live.get(id)?.name ?? '', ...(ctx.categoryName ? { category: ctx.categoryName } : {}) };
  const habit = findSplitHabit(
    { ...(input.merchant ? { merchant: input.merchant } : {}), ...(friendly ? { categoryId: input.categoryId! } : {}), at: input.occurredAt, ...(seen !== undefined ? { seenAtMerchant: seen } : {}) },
    history,
    names,
  );
  // One split at a shop is not a pattern yet.
  const shopOk = habit?.basis === 'merchant' && habit.times >= 2 && habit.confidence >= min;
  if (habit && shopOk) return { groupId: habit.groupId, memberIds: habit.memberIds, splitType: habit.splitType, reason: habit.reason, confidence: habit.confidence, basis: 'merchant' };

  const day = input.occurredAt.slice(0, 10);
  const trip = [...live.values()].find((g) => g.kind === 'group' && g.startsOn && g.endsOn && g.startsOn <= day && day <= g.endsOn);
  if (trip && (friendly || !input.categoryId)) {
    return { groupId: trip.id, memberIds: [...trip.memberIds], splitType: 'equal', reason: `You are on ${trip.name} now. Split this with the group?`, confidence: 0.6, basis: 'trip' };
  }
  if (habit?.basis === 'category' && friendly && habit.confidence >= min) {
    return { groupId: habit.groupId, memberIds: habit.memberIds, splitType: habit.splitType, reason: habit.reason, confidence: habit.confidence, basis: 'category' };
  }
  return null;
}
