import { addDays, addMonths, daysBetween, daysInMonth, money, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import type { Reminder } from './investments';

export const BILLS_KEY = 'bills';

export type BillRepeat = 'monthly' | 'quarterly' | 'yearly' | 'once';
export type BillStatus = 'upcoming' | 'soon' | 'overdue' | 'paid';

export interface BillPayment {
  /** The due date of the cycle this pays. */
  due: IsoDate;
  /** The day it was paid. */
  on: IsoDate;
  amountMinor: number;
  /** The expense entry made for it, if any. Undoing the payment deletes it. */
  entryId?: string;
}

export interface Bill {
  id: string;
  name: string;
  currency: CurrencyCode;
  /** Fixed amount, or the usual amount when it varies (0 when unknown). Positive minor units. */
  amountMinor: number;
  varies: boolean;
  /** The first due date. Later ones repeat from it, so a day 31 bill lands on the 30th or 28th in short months. */
  dueOn: IsoDate;
  repeat: BillRepeat;
  categoryId?: string;
  /** Account it is paid from. */
  accountId?: string;
  /** Days before the due date to remind. 0 reminds on the day only. */
  remindDays: number;
  /** Words that identify it in a bank message, such as "dewa" or "airtel". Defaults to the name's words. */
  keywords?: string[];
  payments: BillPayment[];
}

const STEP: Record<BillRepeat, number> = { monthly: 1, quarterly: 3, yearly: 12, once: 0 };
export const REPEAT_LABEL: Record<BillRepeat, string> = { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', once: 'Once' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "5 Dec" */
export const shortDate = (d: IsoDate): string => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

/** The k-th due date (k = 0 is the first). */
const nth = (b: Bill, k: number): IsoDate => addMonths(b.dueOn, k * STEP[b.repeat]);

/** Every due date from `from` to `to`, both inclusive. */
export function dueDatesBetween(b: Bill, from: IsoDate, to: IsoDate): IsoDate[] {
  if (b.repeat === 'once') return b.dueOn >= from && b.dueOn <= to ? [b.dueOn] : [];
  const step = STEP[b.repeat];
  const out: IsoDate[] = [];
  // Jump close to `from` instead of walking from the first due date.
  const months = (Number(from.slice(0, 4)) - Number(b.dueOn.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(b.dueOn.slice(5, 7));
  for (let k = Math.max(0, Math.floor(months / step) - 1); ; k++) {
    const d = nth(b, k);
    if (d > to) break;
    if (d >= from) out.push(d);
  }
  return out;
}

/** The first due date on or after `today`, or null for a one-off already past. */
export function nextDueDate(b: Bill, today: IsoDate): IsoDate | null {
  if (b.repeat === 'once') return b.dueOn >= today ? b.dueOn : null;
  return dueDatesBetween(b, today, addMonths(today, STEP[b.repeat] + 1))[0] ?? null;
}

/** The last due date before `today`, or null. */
export function prevDueDate(b: Bill, today: IsoDate): IsoDate | null {
  if (b.dueOn >= today) return null;
  if (b.repeat === 'once') return b.dueOn;
  const list = dueDatesBetween(b, addMonths(today, -(STEP[b.repeat] + 1)), addDays(today, -1));
  return list[list.length - 1] ?? null;
}

export const paymentFor = (b: Bill, due: IsoDate): BillPayment | undefined => b.payments.find((x) => x.due === due);

/** The amount to show: the fixed amount, or for a varying bill the last amount paid when no usual amount is set. */
export function billAmount(b: Bill): number {
  if (b.amountMinor > 0) return b.amountMinor;
  const last = [...b.payments].sort((x, y) => y.due.localeCompare(x.due))[0];
  return last?.amountMinor ?? 0;
}

export interface BillState {
  status: BillStatus;
  /** The cycle the row is about: the overdue one, the next one, or the one just paid. Null only for an unpaid one-off with no date, which cannot happen. */
  due: IsoDate;
  daysLeft: number;
  paid?: BillPayment;
}

/** Where a bill stands today. The last missed cycle shows as overdue until paid. A cycle paid early
 *  or recently shows as paid until the next one is within `soonDays`. */
export function billState(b: Bill, today: IsoDate, soonDays = 7): BillState {
  const prev = prevDueDate(b, today);
  const next = nextDueDate(b, today);
  const at = (due: IsoDate, status: BillStatus): BillState => {
    const paid = paymentFor(b, due);
    return { status, due, daysLeft: daysBetween(today, due), ...(paid ? { paid } : {}) };
  };
  if (prev && !paymentFor(b, prev)) return at(prev, 'overdue');
  if (next && paymentFor(b, next)) return at(next, 'paid');
  if (next && daysBetween(today, next) <= soonDays) return at(next, 'soon');
  if (prev) return at(prev, 'paid');
  return at(next ?? b.dueOn, 'upcoming');
}

export function markPaid(b: Bill, due: IsoDate, on: IsoDate, amountMinor: number, entryId?: string): Bill {
  const rest = b.payments.filter((x) => x.due !== due);
  return { ...b, payments: [...rest, { due, on, amountMinor, ...(entryId ? { entryId } : {}) }].sort((x, y) => x.due.localeCompare(y.due)) };
}

export function unmarkPaid(b: Bill, due: IsoDate): Bill {
  return { ...b, payments: b.payments.filter((x) => x.due !== due) };
}

export interface BillTotals {
  /** Everything due this month, paid or not. */
  dueMinor: number;
  dueCount: number;
  paidMinor: number;
  paidCount: number;
  /** Overdue now, from this month or the last cycle. */
  overdueMinor: number;
  overdueCount: number;
}

/** Totals per currency for the summary strip: due in today's month, paid of those, and overdue now. */
export function billTotals(bills: readonly Bill[], today: IsoDate): Record<string, BillTotals> {
  const out: Record<string, BillTotals> = {};
  const start = `${today.slice(0, 8)}01`;
  const end = `${today.slice(0, 8)}${String(daysInMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)))).padStart(2, '0')}`;
  const get = (c: string) => (out[c] ??= { dueMinor: 0, dueCount: 0, paidMinor: 0, paidCount: 0, overdueMinor: 0, overdueCount: 0 });
  for (const b of bills) {
    for (const due of dueDatesBetween(b, start, end)) {
      const t = get(b.currency);
      const paid = paymentFor(b, due);
      t.dueMinor += paid?.amountMinor ?? billAmount(b);
      t.dueCount++;
      if (paid) {
        t.paidMinor += paid.amountMinor;
        t.paidCount++;
      }
    }
    const s = billState(b, today);
    if (s.status === 'overdue') {
      const t = get(b.currency);
      t.overdueMinor += billAmount(b);
      t.overdueCount++;
    }
  }
  return out;
}

const GENERIC = new Set(['bill', 'bills', 'the', 'and', 'for', 'payment', 'monthly', 'card', 'rent', 'fee', 'fees']);

/** The words that identify a bill in a message: its own keywords, or the name's longer words. */
export function billKeywords(b: Bill): string[] {
  const own = (b.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (own.length) return own;
  return b.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !GENERIC.has(w));
}

export interface BillMatch {
  bill: Bill;
  /** The cycle the entry pays. */
  due: IsoDate;
  amountMinor: number;
}

/** Finds the bill an incoming spend pays: same currency, merchant or note holds one of the bill's
 *  words, amount within `tolerance` of a fixed bill (any amount for a varying one), and an unpaid
 *  cycle due between 20 days after and 10 days before the spend. The closest match wins.
 *  Pass the result to markPaid(bill, due, entryDay, amountMinor, entry.id). */
export function matchBill(entry: Entry, bills: readonly Bill[], tolerance = 0.1): BillMatch | null {
  if (entry.money.minor >= 0 || entry.kind !== 'expense') return null;
  const text = `${entry.merchant ?? ''} ${entry.note ?? ''}`.toLowerCase();
  if (!text.trim()) return null;
  const amount = -entry.money.minor;
  const day = entry.occurredAt.slice(0, 10);
  let best: (BillMatch & { score: number }) | null = null;
  for (const b of bills) {
    if (b.currency !== entry.money.currency) continue;
    if (!billKeywords(b).some((k) => text.includes(k))) continue;
    if (!b.varies && b.amountMinor > 0 && Math.abs(amount - b.amountMinor) > b.amountMinor * tolerance) continue;
    const cycles = dueDatesBetween(b, addDays(day, -10), addDays(day, 20)).filter((d) => !paymentFor(b, d));
    for (const due of cycles) {
      const gap = Math.abs(daysBetween(day, due));
      const off = b.amountMinor > 0 ? Math.abs(amount - b.amountMinor) / b.amountMinor : 0;
      const score = gap + off * 100;
      if (!best || score < best.score) best = { bill: b, due, amountMinor: amount, score };
    }
  }
  if (!best) return null;
  const { score: _score, ...match } = best;
  return match;
}

const fmt = (minor: number, c: CurrencyCode) => `${c} ${(money(minor, c).minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Phone reminders for each bill's next unpaid due date: some days before (when set) and on the day, at 9am. Only future ones. */
export function billReminders(bills: readonly Bill[], now: string): Reminder[] {
  const today = now.slice(0, 10);
  const out: Reminder[] = [];
  for (const b of bills) {
    const next = nextDueDate(b, today);
    if (!next || paymentFor(b, next)) continue;
    const amount = billAmount(b);
    const what = amount > 0 ? `${b.name}: ${b.varies ? 'about ' : ''}${fmt(amount, b.currency)}` : b.name;
    if (b.remindDays > 0)
      out.push({ id: `bill-${b.id}-early`, at: `${addDays(next, -b.remindDays)}T09:00`, title: `Bill due in ${plural(b.remindDays)}`, text: `${what} is due on ${shortDate(next)}.` });
    out.push({ id: `bill-${b.id}-day`, at: `${next}T09:00`, title: 'Bill due today', text: `${what}. Mark it paid in Tijori once done.` });
  }
  return out.filter((r) => r.at > now).sort((a, b) => a.at.localeCompare(b.at));
}
