import { isSpending, type Entry, type IsoDate } from '@tijori/core';

const key = (m: string | undefined) => (m ?? '').trim().toLowerCase();

/** How one spend sits among the others at the same shop. */
export interface ShopStats {
  /** Spends at this shop in the entry's month, this one included. */
  monthCount: number;
  monthMinor: number;
  /** Every spend at this shop on record, this one included. */
  allCount: number;
  /** The usual bill here, leaving this one out. */
  usualMinor: number;
  /** This bill against the usual one: 2 means twice as big. Null when it is close to usual. */
  times: number | null;
}

/** Null when the entry is not a spend, has no shop name, or is the only one at that shop. */
export function shopStats(entries: readonly Entry[], entry: Entry): ShopStats | null {
  const k = key(entry.merchant);
  if (!k || !isSpending(entry)) return null;
  const month = entry.occurredAt.slice(0, 7);
  let monthCount = 0;
  let monthMinor = 0;
  let allCount = 0;
  let others = 0;
  let othersMinor = 0;
  for (const e of entries) {
    if (!isSpending(e) || key(e.merchant) !== k || e.money.currency !== entry.money.currency) continue;
    const amount = -e.money.minor;
    allCount++;
    if (e.occurredAt.slice(0, 7) === month) {
      monthCount++;
      monthMinor += amount;
    }
    if (e.id !== entry.id) {
      others++;
      othersMinor += amount;
    }
  }
  if (others === 0) return null;
  const usualMinor = Math.round(othersMinor / others);
  const ratio = usualMinor > 0 ? -entry.money.minor / usualMinor : 1;
  return { monthCount, monthMinor, allCount, usualMinor, times: ratio >= 1.5 || ratio <= 0.5 ? Math.round(ratio * 10) / 10 : null };
}

/**
 * The usual bill at a shop, when a new bill there is at least twice as big. Needs two earlier bills, so one odd visit
 * does not set the bar. Null otherwise.
 */
export function bigBill(entries: readonly Entry[], merchant: string | undefined, minor: number, currency: string): { usualMinor: number; times: number } | null {
  const k = key(merchant);
  if (!k || minor >= 0) return null;
  let n = 0;
  let sum = 0;
  for (const e of entries) {
    if (!isSpending(e) || key(e.merchant) !== k || e.money.currency !== currency) continue;
    n++;
    sum += -e.money.minor;
  }
  if (n < 2) return null;
  const usualMinor = Math.round(sum / n);
  const times = usualMinor > 0 ? -minor / usualMinor : 0;
  return times >= 2 ? { usualMinor, times: Math.round(times * 10) / 10 } : null;
}

export interface RecentShop {
  merchant: string;
  categoryId?: string;
  accountId: string;
}

/** The shops paid most recently, newest first, each once, with the category and account used last time. */
export function recentShops(entries: readonly Entry[], max = 6): RecentShop[] {
  const sorted = [...entries].filter((e) => e.kind === 'expense' && key(e.merchant)).sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1));
  const seen = new Set<string>();
  const out: RecentShop[] = [];
  for (const e of sorted) {
    const k = key(e.merchant);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ merchant: e.merchant!.trim(), accountId: e.accountId, ...(e.categoryId ? { categoryId: e.categoryId } : {}) });
    if (out.length >= max) break;
  }
  return out;
}

/** Shops whose name starts with, or holds, what was typed. Everything when nothing is typed. */
export function matchShops(shops: readonly RecentShop[], typed: string): RecentShop[] {
  const t = typed.trim().toLowerCase();
  if (!t) return [...shops];
  return shops.filter((s) => s.merchant.toLowerCase().includes(t) && s.merchant.toLowerCase() !== t);
}
