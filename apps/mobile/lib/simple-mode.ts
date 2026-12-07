import type { Entry } from '@tijori/core';

/** True when the phone shows the big, simple home (for a parent) instead of the full app. */
export const SIMPLE_MODE_KEY = 'simpleMode';
/** The user's first name, for greetings. */
export const USER_NAME_KEY = 'userName';

/** "Mom" from the stored name, or "there" when none is set. JSON-quoted or plain both work. */
export function greetingName(raw: string | null): string {
  if (!raw) return 'there';
  let name = raw;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v === 'string') name = v;
  } catch {
    // stored as plain text
  }
  return name.trim().split(/\s+/)[0] || 'there';
}

export const initialOf = (name: string): string => (name === 'there' ? 'T' : (name[0] ?? 'T').toUpperCase());

/** Currencies with INR first, then the rest alphabetically. */
export const inrFirst = <T extends string>(codes: readonly T[]): T[] => [...codes].sort((a, b) => (a === 'INR' ? -1 : b === 'INR' ? 1 : a.localeCompare(b)));

/** Newest real money movements (no opening balances or balance updates). */
export function recentEntries(entries: readonly Entry[], count = 8): Entry[] {
  return entries
    .filter((e) => e.kind !== 'opening' && e.kind !== 'adjustment')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, count);
}
