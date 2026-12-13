import { personLabel } from './people';
import type { Account, Category, Entry } from '@tijori/core';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const two = (n: number) => String(n).padStart(2, '0');
export const localDate = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** "Friday, 27 November" for the Home header. */
export const longDate = (d: Date): string => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;

export const monthName = (d: Date): string => MONTHS[d.getMonth()]!;

/** "Today", "Yesterday", or "Mon 24 November" for an entry's local `YYYY-MM-DDTHH:mm`. */
export function dayLabel(occurredAt: string, now: Date): string {
  const day = occurredAt.slice(0, 10);
  if (day === localDate(now)) return 'Today';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day === localDate(y)) return 'Yesterday';
  const [yy, mm, dd] = day.split('-').map(Number);
  const d = new Date(yy!, mm! - 1, dd!);
  return `${DAYS[d.getDay()]!.slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export const timeOf = (occurredAt: string): string => occurredAt.slice(11, 16);

/** "Today, 13:42" */
export const whenLabel = (occurredAt: string, now: Date): string => `${dayLabel(occurredAt, now)}, ${timeOf(occurredAt)}`;

const SOURCE: Record<string, string> = { sms: 'SMS', shortcut: 'Shortcut', statement: 'Statement', manual: 'Manual' };

export const categoryName = (categories: Category[], id: string | undefined): string | undefined => categories.find((c) => c.id === id)?.name;

/** Row meta in the design's "Groceries · SMS" form. */
export function entryMeta(e: Entry, categories: Category[]): string {
  const label = categoryName(categories, e.categoryId) ?? (e.kind === 'transfer' ? 'Transfer' : e.kind === 'refund' ? 'Refund' : e.kind === 'income' ? 'Income' : e.kind === 'adjustment' ? 'Balance update' : 'Uncategorized');
  return `${label} · ${SOURCE[e.source] ?? e.source}`;
}

const ownLabel = (a: Account): string => (a.kind === 'cash' ? 'Cash wallet' : a.last4 ? `${a.institution} ••${a.last4}` : a.institution);
/** An account's name. A watched person's account says whose it is. */
export const accountLabel = (a: Account | undefined): string => {
  if (!a) return 'Unknown account';
  const who = personLabel(a.profileId);
  return who ? `${ownLabel(a)} · ${who}` : ownLabel(a);
};

export const CURRENCY_NAME: Record<string, string> = { AED: 'UAE Dirham', USD: 'US Dollar', INR: 'Indian Rupee' };

/** Groups entries (newest first) by day label, keeping order. */
export function groupByDay<T extends { occurredAt: string }>(items: T[], now: Date): { day: string; rows: T[] }[] {
  const out: { day: string; rows: T[] }[] = [];
  for (const it of items) {
    const day = dayLabel(it.occurredAt, now);
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(it);
    else out.push({ day, rows: [it] });
  }
  return out;
}

/** Sum of this calendar month's spending per currency, positive minor units. */
export function spentThisMonth(entries: Entry[], now: Date): Record<string, number> {
  const prefix = localDate(now).slice(0, 7);
  const out: Record<string, number> = {};
  for (const e of entries) {
    if (e.kind !== 'expense' || !e.occurredAt.startsWith(prefix)) continue;
    out[e.money.currency] = (out[e.money.currency] ?? 0) + Math.abs(e.money.minor);
  }
  return out;
}

const KIND_TITLE: Record<string, string> = { expense: 'Spent', income: 'Money in', transfer: 'Transfer', refund: 'Refund', opening: 'Opening balance', investment: 'Investment', adjustment: 'Balance update' };
/** Words an SMS reader picks up by mistake as a name: "your account no", a masked account number, a bare IBAN. */
const JUNK = /^(?:(?:your|my|the)\s+)?(?:account|a\/c|acct?|card)(?:\s+(?:no|number|ending))?\.?$|^[A-Z]{2}\d{2}[\dX]{6,}[\dX-]*$|^[\dX*-]{6,}$/i;

/** A name read off an SMS, or undefined when it is not a name at all. */
export const cleanMerchant = (m: string | undefined): string | undefined => (m && !JUNK.test(m.trim()) ? m : undefined);

/** The title for an entry row: who it was with, else its category, else what kind of entry it is. Never a raw code. */
export function entryTitle(e: Entry, categories: Category[]): string {
  return cleanMerchant(e.merchant) ?? categoryName(categories, e.categoryId) ?? KIND_TITLE[e.kind] ?? 'Entry';
}
