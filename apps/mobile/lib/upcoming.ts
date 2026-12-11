import { addDays, addMonths, daysBetween, outstanding, type Account, type CurrencyCode, type IsoDate } from '@tijori/core';
import { REPEAT_LABEL, billAmount, dueDatesBetween, paymentFor, prevDueDate, type Bill } from './bills';
import { cardDueDate, cardName, isCard, type CardSettings } from './cards';
import type { UpcomingPremium } from './insurance';
import { endsOn, loanRows, type Loan } from './loans';
import type { Person } from './persisted';
import { depositMaturity, depositNow, depositProgress, nextSipDate, type Deposit, type Sip } from './investments';

export type UpcomingTag = 'Bill' | 'SIP' | 'FD' | 'RD' | 'Card' | 'Insurance' | 'EMI' | 'Give' | 'Take';

export interface UpcomingRow {
  id: string;
  on: IsoDate;
  name: string;
  tag: UpcomingTag;
  meta: string;
  /** Positive minor units; absent when unknown. */
  amountMinor?: number;
  currency: CurrencyCode;
  /** 'out' is money leaving (bills, SIPs, card dues, premiums). 'in' is money arriving (a deposit maturing). */
  direction: 'in' | 'out';
  overdue?: boolean;
  /** Screen to open on tap. */
  href?: string;
}

export interface UpcomingSources {
  bills?: readonly Bill[];
  /** Card accounts with their outstanding balance (positive minor units owed). */
  cards?: readonly { account: Account; outstandingMinor: number }[];
  cardSettings?: CardSettings;
  deposits?: readonly Deposit[];
  sips?: readonly Sip[];
  loans?: readonly Loan[];
  /** Give & Take people with a due date. */
  people?: readonly Person[];
  /** Rows built elsewhere, such as insurance premiums. */
  extra?: readonly UpcomingRow[];
}

/** Everything due from today to `days` ahead, plus bills already overdue, soonest first. */
export function upcomingRows(src: UpcomingSources, today: IsoDate, days = 30): UpcomingRow[] {
  const end = addDays(today, days);
  const rows: UpcomingRow[] = [...loanRows(src.loans ?? [], today, end)];
  for (const b of src.bills ?? []) {
    const amount = billAmount(b);
    const base = { name: b.name, tag: 'Bill' as const, currency: b.currency, direction: 'out' as const, href: `/bill?id=${b.id}`, ...(amount > 0 ? { amountMinor: amount } : {}) };
    const prev = prevDueDate(b, today);
    if (prev && !paymentFor(b, prev)) rows.push({ ...base, id: `bill-${b.id}-${prev}`, on: prev, meta: `Overdue · ${REPEAT_LABEL[b.repeat]}`, overdue: true });
    for (const due of dueDatesBetween(b, today, end)) {
      if (paymentFor(b, due)) continue;
      rows.push({ ...base, id: `bill-${b.id}-${due}`, on: due, meta: `${REPEAT_LABEL[b.repeat]}${b.varies ? ' · Amount varies' : ''}` });
    }
  }
  for (const x of src.people ?? []) {
    const left = outstanding(x);
    if (!x.dueOn || left.minor <= 0 || x.dueOn > end) continue;
    const late = x.dueOn < today;
    rows.push({
      id: `person-${x.id}-${x.dueOn}`,
      on: x.dueOn,
      name: x.direction === 'give' ? `${x.name} pays you back` : `Pay ${x.name} back`,
      tag: x.direction === 'give' ? 'Give' : 'Take',
      meta: late ? 'Overdue · Give & Take' : 'Give & Take',
      amountMinor: left.minor,
      currency: left.currency,
      direction: x.direction === 'give' ? 'in' : 'out',
      href: '/give-take',
      ...(late ? { overdue: true } : {}),
    });
  }
  for (const { account, outstandingMinor } of src.cards ?? []) {
    if (!isCard(account)) continue;
    const s = src.cardSettings?.[account.id];
    const due = s ? cardDueDate(s, today) : null;
    if (!due || due > end) continue;
    rows.push({
      id: `card-${account.id}-${due}`,
      on: due,
      name: cardName(account),
      tag: 'Card',
      meta: outstandingMinor <= 0 ? 'Nothing owed now' : s?.minDueMinor ? 'Card bill · Minimum due set' : 'Card bill',
      currency: account.currency,
      direction: 'out',
      href: '/cards',
      ...(outstandingMinor > 0 ? { amountMinor: outstandingMinor } : {}),
    });
  }
  for (const s of src.sips ?? []) {
    if (!(s.monthlyMinor > 0)) continue;
    for (let on = nextSipDate(s, today); on <= end; on = addMonths(on, 1))
      rows.push({ id: `sip-${s.id}-${on}`, on, name: s.name, tag: 'SIP', meta: s.platform ? `${s.platform} · Monthly` : 'Monthly instalment', amountMinor: s.monthlyMinor, currency: s.currency, direction: 'out', href: `/sip?id=${s.id}` });
  }
  for (const d of src.deposits ?? []) {
    const p = depositProgress(d, today);
    if (p.daysLeft < 0 || p.maturesOn > end) continue;
    rows.push({
      id: `dep-${d.id}`,
      on: p.maturesOn,
      name: `${d.bank} ${d.kind}`,
      tag: d.kind,
      meta: d.autoRenew ? 'Renews' : 'Matures',
      amountMinor: depositMaturity(depositNow(d, today).term).maturityValue.minor,
      currency: d.currency,
      direction: 'in',
      href: `/deposit?id=${d.id}`,
    });
  }
  for (const r of src.extra ?? []) if (r.on >= today && r.on <= end) rows.push(r);
  return rows.sort((a, b) => a.on.localeCompare(b.on) || a.name.localeCompare(b.name));
}

/** How far ahead "View all" looks: a year at least, further when a deposit or loan ends later, and never past five years. */
export function allHorizon(src: Pick<UpcomingSources, 'deposits' | 'loans'>, today: IsoDate): number {
  let days = 365;
  for (const d of src.deposits ?? []) days = Math.max(days, daysBetween(today, depositProgress(d, today).maturesOn));
  for (const l of src.loans ?? []) {
    const end = endsOn(l, today);
    if (end) days = Math.max(days, daysBetween(today, end));
  }
  return Math.min(days, 1825);
}

export const PAGE_SIZE = 20;

/** One page of rows, with the number of pages. `page` counts from 0 and is kept inside the range. */
export function paginate<T>(rows: readonly T[], page: number, size = PAGE_SIZE): { items: T[]; page: number; pages: number } {
  if (!Number.isFinite(size)) return { items: [...rows], page: 0, pages: 1 };
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(Math.max(0, page), pages - 1);
  return { items: rows.slice(at * size, at * size + size), page: at, pages };
}

/** Insurance premiums from lib/insurance's upcomingPremiums, as rows for `extra`. */
export function premiumRows(premiums: readonly UpcomingPremium[]): UpcomingRow[] {
  return premiums.map((x) => ({
    id: `ins-${x.id}-${x.on}`,
    on: x.on,
    name: x.title.replace(/^Premium · /, ''),
    tag: 'Insurance' as const,
    meta: 'Premium',
    currency: x.amount.currency,
    direction: 'out' as const,
    ...(x.amount.minor > 0 ? { amountMinor: x.amount.minor } : {}),
  }));
}

/** Money going out per currency, and how many items in all. */
export function upcomingTotals(rows: readonly UpcomingRow[]): { out: Record<string, number>; in: Record<string, number>; count: number } {
  const res = { out: {} as Record<string, number>, in: {} as Record<string, number>, count: rows.length };
  for (const r of rows) {
    if (!r.amountMinor) continue;
    const side = res[r.direction];
    side[r.currency] = (side[r.currency] ?? 0) + r.amountMinor;
  }
  return res;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface UpcomingDay {
  on: IsoDate;
  weekday: string;
  day: number;
  /** "Today", "Tomorrow", "In 5 days" or "Overdue". */
  label: string;
  rows: UpcomingRow[];
}

/** Rows grouped by date, in order. */
export function groupUpcoming(rows: readonly UpcomingRow[], today: IsoDate): UpcomingDay[] {
  const out: UpcomingDay[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.on === r.on) {
      last.rows.push(r);
      continue;
    }
    const [y, m, d] = r.on.split('-').map(Number) as [number, number, number];
    const n = daysBetween(today, r.on);
    out.push({ on: r.on, weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!, day: d, label: n < 0 ? 'Overdue' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`, rows: [r] });
  }
  return out;
}
