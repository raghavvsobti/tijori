import type { IsoDateTime } from '../ledger/types';
import type { MemberId, SplitType } from './split';

/** One past split bill, as the habit finder needs it. */
export interface SplitHistoryItem {
  groupId: string;
  /** People who had a share. */
  memberIds: MemberId[];
  splitType: SplitType;
  merchant?: string;
  categoryId?: string;
  at: IsoDateTime;
}

/** A guess at how to split a new bill, from past bills. */
export interface SplitHabit {
  groupId: string;
  memberIds: MemberId[];
  splitType: SplitType;
  /** 0 to 1. */
  confidence: number;
  /** How many past bills match. */
  times: number;
  basis: 'merchant' | 'category';
  /** Short, plain reason to show. */
  reason: string;
}

export interface HabitQuery {
  merchant?: string;
  categoryId?: string;
  /** Time of the new bill. Older bills count less. Defaults to the newest bill in history. */
  at?: IsoDateTime;
  /** How many spends at this shop there were in all, split or not. Lowers the guess for shops you rarely split. */
  seenAtMerchant?: number;
}

export interface HabitNames {
  group?: (groupId: string) => string;
  category?: (categoryId: string) => string;
}

/** Shop names vary ("STARBUCKS #123 DUBAI", "Starbucks Coffee"). This keeps the part that names the shop. */
export function merchantKey(name: string | undefined): string {
  if (!name) return '';
  const words = name
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NOISE.has(w));
  // The first real word names the shop. A short lead word such as "al" keeps the next one with it.
  if (words.length > 1 && PREFIX.has(words[0]!)) return `${words[0]} ${words[1]}`;
  return words[0] ?? '';
}
const PREFIX = new Set(['al', 'el', 'la', 'le', 'de', 'mc', 'mr', 'dr', 'big', 'new', 'royal']);
const NOISE = new Set(['the', 'llc', 'ltd', 'pvt', 'fze', 'fzco', 'co', 'inc', 'pos', 'www', 'com', 'dubai', 'uae', 'ae', 'in', 'india', 'branch', 'store', 'payment', 'upi', 'to', 'at']);

const HALF_LIFE_DAYS = 90;
const days = (a: IsoDateTime, b: IsoDateTime): number => Math.max(0, (Date.parse(`${a.slice(0, 16)}:00Z`) - Date.parse(`${b.slice(0, 16)}:00Z`)) / 86_400_000) || 0;

interface HabitPick {
  groupId: string;
  memberIds: MemberId[];
  splitType: SplitType;
  weight: number;
  times: number;
}

function best(items: readonly SplitHistoryItem[], now: IsoDateTime): { pick: HabitPick; consistency: number } | null {
  if (!items.length) return null;
  const groups = new Map<string, HabitPick>();
  let total = 0;
  for (const it of items) {
    const ids = [...new Set(it.memberIds)].sort();
    const key = `${it.groupId}|${ids.join(',')}|${it.splitType}`;
    const w = 0.5 ** (days(now, it.at) / HALF_LIFE_DAYS);
    total += w;
    const g = groups.get(key) ?? { groupId: it.groupId, memberIds: ids, splitType: it.splitType, weight: 0, times: 0 };
    g.weight += w;
    g.times++;
    groups.set(key, g);
  }
  const pick = [...groups.values()].sort((a, b) => b.weight - a.weight || b.times - a.times)[0]!;
  return { pick, consistency: total > 0 ? pick.weight / total : 0 };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const timesText = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * How you usually split at this shop, or else in this category. Null when there is no habit.
 * Confidence grows with how many times you did it and how often you did it the same way.
 */
export function findSplitHabit(q: HabitQuery, history: readonly SplitHistoryItem[], names: HabitNames = {}): SplitHabit | null {
  const now = q.at ?? history.reduce<IsoDateTime>((m, h) => (h.at > m ? h.at : m), '1970-01-01T00:00');
  const groupName = (id: string) => names.group?.(id) || 'this group';
  const key = merchantKey(q.merchant);
  let byShop: SplitHabit | null = null;
  if (key) {
    const items = history.filter((h) => merchantKey(h.merchant) === key);
    const b = best(items, now);
    if (b) {
      const volume = 1 - 0.5 ** items.length;
      const seen = Math.max(q.seenAtMerchant ?? items.length, items.length);
      const rate = items.length / seen;
      const shop = q.merchant!.trim();
      byShop = {
        groupId: b.pick.groupId,
        memberIds: b.pick.memberIds,
        splitType: b.pick.splitType,
        confidence: round2(b.consistency * volume * (0.5 + 0.5 * rate)),
        times: b.pick.times,
        basis: 'merchant',
        reason: `You split ${shop} with ${groupName(b.pick.groupId)} ${timesText(b.pick.times)} before.`,
      };
    }
  }
  let byCategory: SplitHabit | null = null;
  if (q.categoryId) {
    const items = history.filter((h) => h.categoryId === q.categoryId);
    const b = items.length >= 3 ? best(items, now) : null;
    if (b) {
      const volume = 1 - 0.5 ** items.length;
      const cat = names.category?.(q.categoryId) || q.categoryId;
      byCategory = {
        groupId: b.pick.groupId,
        memberIds: b.pick.memberIds,
        splitType: b.pick.splitType,
        confidence: round2(b.consistency * volume * 0.7),
        times: b.pick.times,
        basis: 'category',
        reason: `You often split ${cat} with ${groupName(b.pick.groupId)}.`,
      };
    }
  }
  if (byShop && (!byCategory || byShop.confidence >= byCategory.confidence)) return byShop;
  return byCategory;
}
