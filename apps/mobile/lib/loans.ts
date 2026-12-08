import { addDays, formatMoney, money, type CurrencyCode, type IsoDate } from '@tijori/core';
import type { Reminder } from './investments';
import type { UpcomingRow } from './upcoming';

/** Settings key for loans and EMIs, such as a credit card EMI or a personal loan. */
export const LOANS_KEY = 'loans';

export interface Loan {
  id: string;
  name: string;
  currency: CurrencyCode;
  /** One monthly instalment, in minor units. */
  emiMinor: number;
  /** Day of the month the EMI goes out, 1 to 28. */
  day: number;
  /** Instalments still to pay as of `asOf`. */
  left: number;
  asOf: IsoDate;
  /** The credit card this loan sits on. Its balance blocks part of the card's limit. */
  cardId?: string;
  /** The amount borrowed, in minor units. */
  principalMinor?: number;
  /** Interest per year in percent. Zero or missing means a flat loan with no interest. */
  ratePct?: number;
  /** Processing charges paid for the loan, in minor units. */
  feeMinor?: number;
  /** Instalments in the whole loan. */
  tenure?: number;
  /** The date of the first EMI, as the bank's statement gives it. */
  firstOn?: IsoDate;
}

/** The EMI for a loan: the usual reducing-balance formula, or principal over months when there is no interest. */
export function emiFor(principalMinor: number, ratePct: number, months: number): number {
  if (!(principalMinor > 0) || !(months > 0)) return 0;
  const r = ratePct / 1200;
  if (!(r > 0)) return Math.round(principalMinor / months);
  const f = Math.pow(1 + r, months);
  return Math.round((principalMinor * r * f) / (f - 1));
}

/** What the loan costs in all: every EMI plus the processing charges. */
export const totalPayable = (l: Loan): number => ((l.ratePct ?? 0) === 0 && l.principalMinor ? l.principalMinor : l.emiMinor * (l.tenure ?? l.left)) + (l.feeMinor ?? 0);

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (l: Pick<Loan, 'day'>) => Math.min(28, Math.max(1, Math.round(l.day)));

/** EMI dates after `after` (exclusive) up to `until` (exclusive), oldest first. */
function datesBetween(day: number, after: IsoDate, until: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  let y = Number(after.slice(0, 4));
  let m = Number(after.slice(5, 7));
  for (let i = 0; i < 600; i++) {
    const d = `${y}-${pad(m)}-${pad(day)}`;
    if (d >= until) break;
    if (d > after) out.push(d);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Instalments still to pay today. An EMI due today still counts as to pay. */
export function emisLeft(l: Loan, today: IsoDate): number {
  return Math.max(0, l.left - datesBetween(dayOf(l), l.asOf, today).length);
}

/** The borrowed amount still to repay: what the rest of the EMIs are worth without interest. This is the part that blocks the card limit. */
export function outstandingMinor(l: Loan, today: IsoDate): number {
  const left = emisLeft(l, today);
  const r = (l.ratePct ?? 0) / 1200;
  if (!(left > 0)) return 0;
  if (!(r > 0)) return left * l.emiMinor;
  return Math.round((l.emiMinor * (1 - Math.pow(1 + r, -left))) / r);
}

/** Loans sitting on one card, and the limit they block. */
export const loansOn = (loans: readonly Loan[], cardId: string): Loan[] => loans.filter((l) => l.cardId === cardId);
export const blockedOn = (loans: readonly Loan[], cardId: string, today: IsoDate): number => loansOn(loans, cardId).reduce((s, l) => s + outstandingMinor(l, today), 0);
export const monthlyOn = (loans: readonly Loan[], cardId: string, today: IsoDate): number =>
  loansOn(loans, cardId)
    .filter((l) => emisLeft(l, today) > 0)
    .reduce((s, l) => s + l.emiMinor, 0);

/** The next EMI date on or after today, or null when the loan is paid off. */
export function nextEmi(l: Loan, today: IsoDate): IsoDate | null {
  if (emisLeft(l, today) <= 0) return null;
  const d = dayOf(l);
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const here = `${y}-${pad(m)}-${pad(d)}`;
  const first = here >= today ? here : m === 12 ? `${y + 1}-01-${pad(d)}` : `${y}-${pad(m + 1)}-${pad(d)}`;
  return first > l.asOf ? first : (datesBetween(d, l.asOf, '9999-12-31')[0] ?? null);
}

/** The date of the last instalment, or null when paid off. */
export function endsOn(l: Loan, today: IsoDate): IsoDate | null {
  const left = emisLeft(l, today);
  const next = nextEmi(l, today);
  if (!left || !next) return null;
  let y = Number(next.slice(0, 4));
  let m = Number(next.slice(5, 7)) + (left - 1);
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12) + 1;
  return `${y}-${pad(m)}-${pad(dayOf(l))}`;
}

/** Upcoming rows for the next `days` days: each EMI due in the window. */
export function loanRows(loans: readonly Loan[], today: IsoDate, end: IsoDate): UpcomingRow[] {
  const rows: UpcomingRow[] = [];
  for (const l of loans) {
    const next = nextEmi(l, today);
    if (!next || next > end) continue;
    rows.push({ id: `loan-${l.id}-${next}`, on: next, name: l.name, tag: 'EMI', meta: `${emisLeft(l, today)} left`, amountMinor: l.emiMinor, currency: l.currency, direction: 'out', href: `/loan?id=${l.id}` });
  }
  return rows;
}

/** Phone reminders for the next three EMIs of each loan: the evening before at 7pm and on the day at 9am. Only future ones. */
export function emiReminders(loans: readonly Loan[], now: string): Reminder[] {
  const today = now.slice(0, 10);
  const out: Reminder[] = [];
  for (const l of loans) {
    const left = emisLeft(l, today);
    let next = nextEmi(l, today);
    const amount = formatMoney(money(l.emiMinor, l.currency));
    for (let i = 0; i < Math.min(3, left) && next; i++) {
      out.push({ id: `emi-${l.id}-${next}-eve`, at: `${addDays(next, -1)}T19:00`, title: 'EMI tomorrow', text: `${l.name}: ${amount} is billed tomorrow. Keep the card limit and balance ready.` });
      out.push({ id: `emi-${l.id}-${next}-day`, at: `${next}T09:00`, title: 'EMI today', text: `${l.name}: ${amount} is billed today.` });
      const after: Loan = { ...l, asOf: next, left: left - i - 1 };
      next = nextEmi(after, next);
    }
  }
  return out.filter((r) => r.at > now).sort((a, b) => a.at.localeCompare(b.at));
}
