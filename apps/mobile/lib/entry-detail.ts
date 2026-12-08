import { allocate, money, type Account, type Entry, type Money, type RawMessage } from '@tijori/core';
import type { Person } from './persisted';

/** People a bill was split with, by entry id: the Give & Take record ids made for it. */
export const SPLITS_KEY = 'billSplits';
export type Splits = Record<string, string[]>;

/** The bank SMS or notification an entry came from, when it was kept. */
export function sourceMessage(entry: Entry, messages: readonly RawMessage[]): RawMessage | undefined {
  return entry.rawMessageId ? messages.find((m) => m.id === entry.rawMessageId) : undefined;
}

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Equal shares of a bill between you and `others` people. You take any leftover fils, so each
 *  person's share is never more than yours. Returns one share per other person. */
export function equalShares(total: Money, others: number): Money[] {
  if (others <= 0) return [];
  const parts = allocate(
    money(Math.abs(total.minor), total.currency),
    Array.from({ length: others + 1 }, () => 1),
  );
  return parts.slice(1);
}

export interface ShareLine {
  name: string;
  minor: number;
}

/** Checks a split: every line needs a name and an amount, and together they can't exceed the bill. */
export function splitError(total: Money, lines: readonly ShareLine[]): string | null {
  if (!lines.length) return 'Add a person to split with';
  if (lines.some((l) => !l.name.trim())) return 'Add a name for each person';
  if (lines.some((l) => !Number.isFinite(l.minor) || l.minor <= 0)) return 'Enter a share for each person';
  if (lines.reduce((s, l) => s + l.minor, 0) > Math.abs(total.minor)) return 'Shares add up to more than the bill';
  return null;
}

/** "They owe me" Give & Take records for each share, the same shape the Give & Take sheet saves. */
export function splitPeople(entry: Entry, lines: readonly ShareLine[], newId: (prefix: string) => string): Person[] {
  const what = entry.merchant?.trim() || entry.note?.trim();
  return lines.map((l) => ({
    id: newId('iou'),
    name: l.name.trim(),
    direction: 'give',
    money: money(l.minor, entry.money.currency),
    payments: [],
    ...(what ? { note: what } : {}),
  }));
}

export interface EntryEdit {
  merchant: string;
  note: string;
  categoryId?: string;
  accountId: string;
  /** "YYYY-MM-DD HH:mm" as typed; a "T" between date and time works too. */
  when: string;
}

/** The form's starting values for an entry. */
export const editOf = (e: Entry): EntryEdit => ({
  merchant: e.merchant ?? '',
  note: e.note ?? '',
  ...(e.categoryId ? { categoryId: e.categoryId } : {}),
  accountId: e.accountId,
  when: e.occurredAt.replace('T', ' '),
});

/** Applies the form to the entry. Amount, kind and source stay as they were. The new account must
 *  hold the entry's currency, and the time can't be in the future. */
export function applyEdit(e: Entry, edit: EntryEdit, accounts: readonly Account[], now: string): { entry: Entry } | { error: string } {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(edit.when.trim());
  if (!m) return { error: 'Date and time as YYYY-MM-DD HH:mm' };
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  const [y, mo, d] = m[1]!.split('-').map(Number) as [number, number, number];
  const day = new Date(y, mo - 1, d);
  const realDay = day.getFullYear() === y && day.getMonth() === mo - 1 && day.getDate() === d;
  if (!realDay || hh > 23 || mm > 59) return { error: 'Date and time as YYYY-MM-DD HH:mm' };
  const occurredAt = `${m[1]}T${String(hh).padStart(2, '0')}:${m[3]}`;
  if (occurredAt > now) return { error: 'Time can’t be in the future' };
  const account = accounts.find((a) => a.id === edit.accountId);
  if (!account) return { error: 'Pick an account' };
  if (account.currency !== e.money.currency) return { error: `Pick an account in ${e.money.currency}` };
  const { merchant: _m, note: _n, categoryId: _c, ...rest } = e;
  const merchant = edit.merchant.trim();
  const note = edit.note.trim();
  return {
    entry: {
      ...rest,
      accountId: account.id,
      occurredAt,
      ...(merchant ? { merchant } : {}),
      ...(edit.categoryId ? { categoryId: edit.categoryId } : {}),
      ...(note ? { note } : {}),
    },
  };
}
