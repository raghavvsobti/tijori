import { formatMoney, withRealMoney, type CurrencyCode, type Money } from '@tijori/core';
import type { Tone } from '../theme';
import type { IconName } from '../theme';
import type { GroupType, SplitExpense } from './model';
import type { ActivityItem } from './views';

/** Plain words and small calculations for the SplitMoney screens. Pure. */

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => Array.from(w)[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

const TONES: Tone[] = ['blue', 'orange', 'purple', 'pink', 'teal', 'green', 'red'];
/** The same name always gets the same colour. */
export function avatarTone(name: string): Tone {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}

const money = (m: Money) => formatMoney({ minor: Math.abs(m.minor), currency: m.currency });
const list = (parts: string[]) => parts.join(' + ');

export type BalanceKind = 'owed' | 'owe' | 'settled' | 'mixed';

/** What a friend's balances say, in words: "owes you AED 45", "you owe AED 12", "settled up". */
export function friendBalance(balances: readonly Money[]): { text: string; kind: BalanceKind } {
  const owed = balances.filter((m) => m.minor > 0);
  const owe = balances.filter((m) => m.minor < 0);
  if (!owed.length && !owe.length) return { text: 'settled up', kind: 'settled' };
  if (owed.length && owe.length) return { text: `owes you ${list(owed.map(money))}, you owe ${list(owe.map(money))}`, kind: 'mixed' };
  if (owed.length) return { text: `owes you ${list(owed.map(money))}`, kind: 'owed' };
  return { text: `you owe ${list(owe.map(money))}`, kind: 'owe' };
}

/** Your balance in a group: "you are owed AED 120", "you owe AED 40", "settled up". */
export function groupBalance(myNet: readonly Money[]): { text: string; kind: BalanceKind } {
  const owed = myNet.filter((m) => m.minor > 0);
  const owe = myNet.filter((m) => m.minor < 0);
  if (!owed.length && !owe.length) return { text: 'settled up', kind: 'settled' };
  if (owed.length && owe.length) return { text: `you are owed ${list(owed.map(money))}, you owe ${list(owe.map(money))}`, kind: 'mixed' };
  if (owed.length) return { text: `you are owed ${list(owed.map(money))}`, kind: 'owed' };
  return { text: `you owe ${list(owe.map(money))}`, kind: 'owe' };
}

/** "AED 120 + $40", or "Nothing" for no amounts. */
export const moneyList = (m: readonly Money[], empty = 'Nothing'): string => (m.length ? list(m.map(money)) : empty);

export const GROUP_TYPES: { key: GroupType; label: string; icon: IconName; tone: Tone; emoji: string }[] = [
  { key: 'trip', label: 'Trip', icon: 'plane', tone: 'blue', emoji: '✈️' },
  { key: 'home', label: 'Home', icon: 'family', tone: 'orange', emoji: '🏠' },
  { key: 'couple', label: 'Couple', icon: 'heart', tone: 'pink', emoji: '💞' },
  { key: 'friends', label: 'Night out', icon: 'entertainment', tone: 'purple', emoji: '🎉' },
  { key: 'other', label: 'Other', icon: 'other', tone: 'teal', emoji: '🧾' },
];
export const groupLook = (type: GroupType | undefined) => GROUP_TYPES.find((t) => t.key === type) ?? GROUP_TYPES[4]!;

export const AVATAR_EMOJIS = ['😀', '😎', '🤓', '🥳', '🦊', '🐼', '🦁', '🐯', '🐸', '🦄', '🌟', '🔥', '🍀', '🍕', '☕', '🎸'];

/** A friendly reminder to send in a chat. Real amounts: it leaves the screen. */
export function reminderText(name: string, balances: readonly Money[], lastTitle?: string): string {
  const owed = balances.filter((m) => m.minor > 0);
  if (!owed.length) return `Hi ${name}! We are all settled up. Thanks! (Tijori)`;
  const amount = withRealMoney(() => list(owed.map(money)));
  const why = lastTitle ? ` for ${lastTitle}` : '';
  return `Hey ${name}, you owe me ${amount}${why}. Tijori`;
}

/** A short "3 Dec" style day. */
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDay(at: string): string {
  const d = new Date(`${at.slice(0, 10)}T12:00:00`);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "Today", "Yesterday" or "Mon 14 Dec", for a header over a day of bills. */
export function dayLabel(at: string, today: string): string {
  const day = at.slice(0, 10);
  if (day === today) return 'Today';
  const t = new Date(`${today}T12:00:00`);
  t.setDate(t.getDate() - 1);
  const y = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  if (day === y) return 'Yesterday';
  const d = new Date(`${day}T12:00:00`);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Bills and payments in groups of one day, newest first. Input must already be newest first. */
export function byDay<T extends { at: string }>(items: readonly T[], today: string): { label: string; items: T[] }[] {
  const out: { label: string; day: string; items: T[] }[] = [];
  for (const it of items) {
    const day = it.at.slice(0, 10);
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(it);
    else out.push({ label: dayLabel(it.at, today), day, items: [it] });
  }
  return out.map(({ label, items: i }) => ({ label, items: i }));
}

export interface GroupStats {
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  /** Who paid how much, biggest first. */
  paidBy: { key: string; name: string; minor: number }[];
  /** Spend by category id, biggest first. Bills with no category count under "other". */
  byCategory: { categoryId: string; minor: number }[];
}

/** Totals for one group in one currency: who paid and what it went on. */
export function groupStats(expenses: readonly SplitExpense[], currency: CurrencyCode, nameOf: (memberId: string) => string): GroupStats {
  const paid = new Map<string, number>();
  const cats = new Map<string, number>();
  let total = 0;
  let count = 0;
  for (const e of expenses) {
    if (e.currency !== currency) continue;
    count++;
    total += e.totalMinor;
    for (const [k, v] of Object.entries(e.paid)) paid.set(k, (paid.get(k) ?? 0) + v);
    const c = e.categoryId ?? 'other';
    cats.set(c, (cats.get(c) ?? 0) + e.totalMinor);
  }
  return {
    currency,
    totalMinor: total,
    count,
    paidBy: [...paid.entries()].map(([key, minor]) => ({ key, name: nameOf(key), minor })).sort((a, b) => b.minor - a.minor),
    byCategory: [...cats.entries()].map(([categoryId, minor]) => ({ categoryId, minor })).sort((a, b) => b.minor - a.minor),
  };
}

/** The line under a bill in a list: "Ali paid AED 90.00 · You lent AED 60.00". */
export function expenseSub(item: Pick<ActivityItem, 'kind' | 'yourEffect' | 'byName' | 'currency'>): string {
  const amount = formatMoney({ minor: Math.abs(item.yourEffect), currency: item.currency });
  if (item.yourEffect === 0) return item.kind === 'payment' ? 'Not you' : 'Not involved';
  if (item.kind === 'payment') return item.yourEffect > 0 ? `You paid ${amount}` : `You got ${amount}`;
  return item.yourEffect > 0 ? `You lent ${amount}` : `You borrowed ${amount}`;
}

/** Settle plan sentence: "Ali pays Sara AED 40.00". */
export function transferText(fromName: string, toName: string, m: Money): string {
  const f = fromName === 'You' ? 'You pay' : `${fromName} pays`;
  const t = toName === 'You' ? 'you' : toName;
  return `${f} ${t} ${money(m)}`;
}
