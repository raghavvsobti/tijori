import { addMonths, daysBetween, formatMoney, money, type CurrencyCode, type IsoDate } from '@tijori/core';
import { presetFilters, type Block, type ReportData } from './report';

export const BYAAZ_KEY = 'byaazLoans';

export interface ByaazPayment {
  id: string;
  on: IsoDate;
  minor: number;
  note?: string;
}

/** Money lent to someone at interest. One person can hold several loans, each with its own rate. */
export interface ByaazLoan {
  id: string;
  person: string;
  phone?: string;
  currency: CurrencyCode;
  principalMinor: number;
  /** Interest rate as typed: 2 with per 'month' is the usual "2 rupaye saikda". */
  ratePct: number;
  per: 'month' | 'year';
  /** 'simple': interest on the principal only. 'compound': unpaid interest joins the principal every month. */
  kind: 'simple' | 'compound';
  startOn: IsoDate;
  dueOn?: IsoDate;
  note?: string;
  payments: ByaazPayment[];
  /** Set when the loan is settled or written off. Interest stops here. */
  closedOn?: IsoDate;
  /** How often the interest is to be paid: every month or every year from the loan date. Left out, it follows `per`. */
  collect?: 'month' | 'year';
}

export const monthlyRate = (l: Pick<ByaazLoan, 'ratePct' | 'per'>): number => (l.per === 'month' ? l.ratePct : l.ratePct / 12);
export const rateLabel = (l: Pick<ByaazLoan, 'ratePct' | 'per' | 'kind'>): string => `${l.ratePct}% a ${l.per}${l.kind === 'compound' ? ', compound' : ''}`;

/** Months from a to b the way a lender counts: whole months, then the extra days as a share of 30. */
export function monthsApart(a: IsoDate, b: IsoDate): number {
  if (b <= a) return 0;
  let whole = (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  if (addMonths(a, whole) > b) whole -= 1;
  return whole + Math.min(30, daysBetween(addMonths(a, whole), b)) / 30;
}

export interface LedgerRow {
  date: IsoDate;
  what: 'Loan given' | 'Interest' | 'Interest added to principal' | 'Payment' | 'Closed';
  /** Interest charged up to this date since the row before. */
  interestMinor: number;
  paidMinor: number;
  /** The payment behind a 'Payment' row, so it can be changed. */
  paymentId?: string;
  principalAfter: number;
  interestDueAfter: number;
  note?: string;
}

export interface ByaazStatement {
  asOf: IsoDate;
  principalLeft: number;
  interestDue: number;
  totalDue: number;
  /** All interest charged so far, paid or not. */
  interestCharged: number;
  interestPaid: number;
  principalPaid: number;
  paid: number;
  /** Interest one month adds at today's principal. */
  perMonth: number;
  months: number;
  overdue: boolean;
  settled: boolean;
  rows: LedgerRow[];
}

/**
 * The loan's account up to a date. Interest runs month by month on the principal left. A payment
 * clears interest first, then principal. On a compound loan, interest still unpaid on each monthly
 * date joins the principal.
 */
export function statement(l: ByaazLoan, today: IsoDate): ByaazStatement {
  const asOf = l.closedOn && l.closedOn < today ? l.closedOn : today;
  const rate = monthlyRate(l) / 100;
  let principal = l.principalMinor;
  let due = 0;
  let exact = 0; // interest since the last row, kept unrounded
  let charged = 0;
  let interestPaid = 0;
  let principalPaid = 0;
  let at = l.startOn;
  const rows: LedgerRow[] = [{ date: l.startOn, what: 'Loan given', interestMinor: 0, paidMinor: 0, principalAfter: principal, interestDueAfter: 0, ...(l.note ? { note: l.note } : {}) }];

  type Stop = { date: IsoDate; pay?: ByaazPayment; roll?: boolean };
  const stops: Stop[] = l.payments.filter((p) => p.on >= l.startOn && p.on <= asOf).map((p) => ({ date: p.on, pay: p }));
  if (l.kind === 'compound') for (let n = 1, d = addMonths(l.startOn, 1); d <= asOf && n < 1200; n++, d = addMonths(l.startOn, n)) stops.push({ date: d, roll: true });
  stops.sort((a, b) => a.date.localeCompare(b.date) || Number(!!a.pay) - Number(!!b.pay));

  const accrue = (to: IsoDate) => {
    exact += principal * rate * monthsApart(at, to);
    at = to;
  };
  const book = (): number => {
    const add = Math.round(exact);
    exact = 0;
    due += add;
    charged += add;
    return add;
  };
  for (const s of stops) {
    accrue(s.date);
    if (s.roll) {
      const add = book();
      if (due > 0) {
        principal += due;
        rows.push({ date: s.date, what: 'Interest added to principal', interestMinor: add, paidMinor: 0, principalAfter: principal, interestDueAfter: 0 });
        due = 0;
      }
    } else if (s.pay) {
      const add = book();
      const toInterest = Math.min(due, s.pay.minor);
      const toPrincipal = Math.min(principal, s.pay.minor - toInterest);
      due -= toInterest;
      principal -= toPrincipal;
      interestPaid += toInterest;
      principalPaid += toPrincipal;
      rows.push({ date: s.date, what: 'Payment', interestMinor: add, paidMinor: s.pay.minor, paymentId: s.pay.id, principalAfter: principal, interestDueAfter: due, ...(s.pay.note ? { note: s.pay.note } : {}) });
    }
  }
  accrue(asOf);
  const add = book();
  const settled = !!l.closedOn || (principal === 0 && due === 0 && l.payments.length > 0);
  if (add > 0 || (!settled && rows[rows.length - 1]!.date !== asOf)) rows.push({ date: asOf, what: l.closedOn ? 'Closed' : 'Interest', interestMinor: add, paidMinor: 0, principalAfter: principal, interestDueAfter: due });
  return {
    asOf,
    principalLeft: principal,
    interestDue: due,
    totalDue: principal + due,
    interestCharged: charged,
    interestPaid,
    principalPaid,
    paid: interestPaid + principalPaid,
    perMonth: settled ? 0 : Math.round(principal * rate),
    months: monthsApart(l.startOn, asOf),
    overdue: !settled && !!l.dueOn && l.dueOn < today && principal + due > 0,
    settled,
    rows,
  };
}

export const collectEvery = (l: Pick<ByaazLoan, 'collect' | 'per'>): 'month' | 'year' => l.collect ?? l.per;
export const collectLabel = (l: Pick<ByaazLoan, 'collect' | 'per'>): string => (collectEvery(l) === 'month' ? 'Interest every month' : 'Interest every year');

export interface UpcomingDue {
  loanId: string;
  person: string;
  currency: CurrencyCode;
  on: IsoDate;
  /** Interest this period adds, if nothing is paid before then. */
  interestMinor: number;
  /** Interest waiting on that date: this period plus anything still unpaid from before. */
  dueMinor: number;
  /** Interest not paid by its date, carried into this one. */
  lateMinor: number;
  /** The next date for this loan. */
  first: boolean;
}

/**
 * The next interest dates of a loan, every month or every year from the day it was given, and what each is
 * expected to bring if nothing is paid in between. Settled loans and dates past the pay back date are left out.
 */
export function upcoming(l: ByaazLoan, today: IsoDate, count?: number): UpcomingDue[] {
  if (statement(l, today).settled) return [];
  const step = collectEvery(l) === 'month' ? 1 : 12;
  const n = count ?? (step === 1 ? 6 : 3);
  const out: UpcomingDue[] = [];
  let k = 1;
  while (addMonths(l.startOn, k * step) < today && k < 2400) k++;
  const known = { ...l, payments: l.payments.filter((p) => p.on <= today) };
  // each period runs from the date before it, so the first one counts its whole month or year, not only the days left
  let before = statement(known, addMonths(l.startOn, (k - 1) * step)).interestCharged;
  for (let i = 0; i < n; i++, k++) {
    const on = addMonths(l.startOn, k * step);
    if (l.dueOn && on > l.dueOn && out.length) break;
    const at = statement(known, on);
    const period = at.interestCharged - before;
    out.push({ loanId: l.id, person: l.person, currency: l.currency, on, interestMinor: period, dueMinor: at.interestDue, lateMinor: i === 0 ? Math.max(0, at.interestDue - period) : 0, first: i === 0 });
    before = at.interestCharged;
  }
  return out;
}

/** The next date of every open loan, soonest first: what the Byaaz tab lists as upcoming. */
export function nextDues(loans: readonly ByaazLoan[], today: IsoDate): UpcomingDue[] {
  return loans.flatMap((l) => upcoming(l, today, 1)).sort((a, b) => a.on.localeCompare(b.on) || b.dueMinor - a.dueMinor);
}

/** What this year of loans should bring in interest, month by month, if every loan runs on as it is. */
export function forecast(loans: readonly ByaazLoan[], today: IsoDate, months = 12): { currency: CurrencyCode; total: number; byMonth: { ym: string; minor: number }[] }[] {
  const out = new Map<CurrencyCode, Map<string, number>>();
  const end = addMonths(today, months);
  for (const l of loans) {
    for (const d of upcoming(l, today, collectEvery(l) === 'month' ? months : Math.ceil(months / 12) + 1)) {
      if (d.on > end) continue;
      const m = out.get(d.currency) ?? new Map<string, number>();
      m.set(d.on.slice(0, 7), (m.get(d.on.slice(0, 7)) ?? 0) + d.interestMinor);
      out.set(d.currency, m);
    }
  }
  return [...out.entries()].map(([currency, m]) => {
    const byMonth = [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([ym, minor]) => ({ ym, minor }));
    return { currency, total: byMonth.reduce((t, x) => t + x.minor, 0), byMonth };
  });
}

export interface ByaazTotals {
  currency: CurrencyCode;
  loans: number;
  people: number;
  lentOut: number;
  interestDue: number;
  totalDue: number;
  perMonth: number;
  interestEarned: number;
  overdue: number;
}

/** What is out, due and earned, one line per currency. Settled loans only add to interest earned. */
export function totals(loans: readonly ByaazLoan[], today: IsoDate): ByaazTotals[] {
  const out = new Map<CurrencyCode, ByaazTotals & { names: Set<string> }>();
  for (const l of loans) {
    const s = statement(l, today);
    const t = out.get(l.currency) ?? { currency: l.currency, loans: 0, people: 0, lentOut: 0, interestDue: 0, totalDue: 0, perMonth: 0, interestEarned: 0, overdue: 0, names: new Set<string>() };
    t.interestEarned += s.interestPaid;
    if (!s.settled) {
      t.loans += 1;
      t.names.add(l.person.trim().toLowerCase());
      t.lentOut += s.principalLeft;
      t.interestDue += s.interestDue;
      t.totalDue += s.totalDue;
      t.perMonth += s.perMonth;
      if (s.overdue) t.overdue += 1;
    }
    out.set(l.currency, t);
  }
  return [...out.values()].map(({ names, ...t }) => ({ ...t, people: names.size })).sort((a, b) => a.currency.localeCompare(b.currency));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dmy = (d: IsoDate): string => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const span = (months: number): string => {
  const whole = Math.floor(months);
  const days = Math.round((months - whole) * 30);
  return [whole ? `${whole} month${whole === 1 ? '' : 's'}` : '', days ? `${days} day${days === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ') || 'Today';
};
export const spanLabel = span;

function ledgerBlock(l: ByaazLoan, s: ByaazStatement, title: string): Block {
  const f = (m: number) => formatMoney(money(m, l.currency));
  return {
    type: 'table',
    id: 'transactions',
    title,
    columns: ['Date', 'Entry', 'Interest', 'Paid', 'Principal left', 'Interest due'],
    rows: s.rows.map((r) => [dmy(r.date), r.note ? `${r.what}: ${r.note}` : r.what, r.interestMinor ? f(r.interestMinor) : '', r.paidMinor ? f(r.paidMinor) : '', f(r.principalAfter), f(r.interestDueAfter)]),
    right: [2, 3, 4, 5],
  };
}

/** One loan as an invoice: who owes, on what terms, the account so far and the amount to pay. */
export function invoiceData(l: ByaazLoan, i: { today: IsoDate; now: string; lender: string; number: string }): ReportData {
  const s = statement(l, i.today);
  const f = (m: number) => formatMoney(money(m, l.currency));
  const terms: string[][] = [
    ['Invoice number', i.number],
    ['Invoice date', dmy(i.today)],
    ['Lender', i.lender || 'Not given'],
    ['Borrower', l.person],
    ...(l.phone ? [['Phone', l.phone]] : []),
    ['Loan amount', f(l.principalMinor)],
    ['Given on', dmy(l.startOn)],
    ['Interest', `${rateLabel(l)} (${l.kind === 'compound' ? 'unpaid interest joins the principal each month' : 'on the principal left'})`],
    ['Interest paid', collectEvery(l) === 'month' ? `Every month on day ${Number(l.startOn.slice(8, 10))}` : `Every year on ${dmy(l.startOn).replace(/ \d{4}$/, '')}`],
    ['Time so far', span(s.months)],
    ...(l.dueOn ? [['Pay back by', `${dmy(l.dueOn)}${s.overdue ? ' (overdue)' : ''}`]] : []),
    ...(l.note ? [['For', l.note]] : []),
  ];
  return {
    title: 'Loan invoice',
    heading: l.person,
    name: i.lender,
    ...(i.lender ? { byline: `From ${i.lender}` } : {}),
    generatedAt: i.now,
    filters: { ...presetFilters('me', i.today, l.startOn), range: 'custom', from: l.startOn, to: s.asOf, sections: [] },
    filterNotes: [`Invoice ${i.number}`, `${dmy(l.startOn)} to ${dmy(s.asOf)}`, rateLabel(l), s.settled ? 'Settled' : s.overdue ? 'Overdue' : 'Open'],
    blocks: [
      {
        type: 'kpis',
        id: 'summary',
        title: s.settled ? 'Settled' : `Amount to pay (${l.currency})`,
        currency: l.currency,
        items: [
          { label: 'Total due', value: f(s.totalDue), tone: s.totalDue ? 'red' : 'green', sub: `as of ${dmy(s.asOf)}` },
          { label: 'Principal left', value: f(s.principalLeft), tone: 'blue', sub: `of ${f(l.principalMinor)}` },
          { label: 'Interest due', value: f(s.interestDue), tone: 'orange', sub: `${f(s.interestCharged)} charged so far` },
          { label: 'Paid so far', value: f(s.paid), tone: 'green', sub: `${f(s.interestPaid)} interest, ${f(s.principalPaid)} principal` },
        ],
      },
      { type: 'table', id: 'accounts', title: 'Loan terms', columns: ['Item', 'Detail'], rows: terms },
      ledgerBlock(l, s, 'Account so far'),
      ...(s.settled
        ? []
        : [
            {
              type: 'table' as const,
              id: 'income' as const,
              title: `Next interest dates (${collectEvery(l) === 'month' ? 'monthly' : 'yearly'})`,
              columns: ['Date', 'Interest for the period', 'Interest due then'],
              rows: upcoming(l, i.today).map((d) => [dmy(d.on), f(d.interestMinor), f(d.dueMinor)]),
              right: [1, 2],
              note: 'Expected amounts, if nothing more is paid before each date.',
            },
            {
              type: 'table' as const,
              id: 'loans' as const,
              title: 'If paid later',
              columns: ['Pay on', 'Interest due', 'Total due'],
              rows: [1, 2, 3].map((n) => {
                const later = statement(l, addMonths(i.today, n));
                return [dmy(addMonths(i.today, n)), f(later.interestDue), f(later.totalDue)];
              }),
              right: [1, 2],
              note: 'Assumes no payment in between.',
            },
          ]),
    ],
  };
}

/** The whole book: totals per currency, every loan, each person's share and the money received. */
export function bookData(loans: readonly ByaazLoan[], i: { today: IsoDate; now: string; lender: string }): ReportData {
  const blocks: Block[] = [];
  const first = loans.reduce((m, l) => (l.startOn < m ? l.startOn : m), i.today);
  for (const t of totals(loans, i.today)) {
    const f = (m: number) => formatMoney(money(m, t.currency));
    const mine = loans.filter((l) => l.currency === t.currency).map((l) => ({ l, s: statement(l, i.today) }));
    blocks.push({
      type: 'kpis',
      id: 'summary',
      title: `Summary (${t.currency})`,
      currency: t.currency,
      items: [
        { label: 'Lent out', value: f(t.lentOut), tone: 'blue', sub: `${t.loans} open loan${t.loans === 1 ? '' : 's'}, ${t.people} ${t.people === 1 ? 'person' : 'people'}` },
        { label: 'Interest due', value: f(t.interestDue), tone: 'orange', sub: `${f(t.perMonth)} more each month` },
        { label: 'Total to collect', value: f(t.totalDue), tone: 'red', ...(t.overdue ? { sub: `${t.overdue} overdue` } : {}) },
        { label: 'Interest received', value: f(t.interestEarned), tone: 'green' },
      ],
    });
    const people = new Map<string, number>();
    for (const { l, s } of mine) if (!s.settled) people.set(l.person, (people.get(l.person) ?? 0) + s.totalDue);
    const who = [...people.entries()].sort((a, b) => b[1] - a[1]);
    if (who.length > 1)
      blocks.push({
        type: 'donut',
        id: 'spending',
        title: `Who owes how much (${t.currency})`,
        currency: t.currency,
        total: f(t.totalDue),
        items: who.map(([label, minor]) => ({ label, minor, display: f(minor), pct: t.totalDue ? Math.round((minor / t.totalDue) * 100) : 0 })),
      });
    blocks.push({
      type: 'table',
      id: 'loans',
      title: `Loans (${t.currency})`,
      columns: ['Person', 'Given', 'Amount', 'Rate', 'Time', 'Principal left', 'Interest due', 'Total due', 'Status'],
      rows: mine
        .sort((a, b) => b.s.totalDue - a.s.totalDue)
        .map(({ l, s }) => [l.person, dmy(l.startOn), f(l.principalMinor), rateLabel(l), span(s.months), f(s.principalLeft), f(s.interestDue), f(s.totalDue), s.settled ? 'Settled' : s.overdue ? 'Overdue' : 'Open']),
      right: [2, 5, 6, 7],
    });
    const dues = nextDues(
      mine.map(({ l }) => l),
      i.today,
    );
    if (dues.length)
      blocks.push({
        type: 'table',
        id: 'income',
        title: `Upcoming interest (${t.currency})`,
        columns: ['Date', 'Person', 'Cycle', 'Interest for the period', 'Due then'],
        rows: dues.map((d) => [dmy(d.on), d.person, collectEvery(mine.find(({ l }) => l.id === d.loanId)!.l) === 'month' ? 'Monthly' : 'Yearly', f(d.interestMinor), f(d.dueMinor)]),
        right: [3, 4],
        note: `Next 12 months: about ${f(
          forecast(
            mine.map(({ l }) => l),
            i.today,
            12,
          )[0]?.total ?? 0,
        )} in interest.`,
      });
    const got = mine.flatMap(({ l }) => l.payments.map((p) => ({ l, p }))).sort((a, b) => b.p.on.localeCompare(a.p.on));
    if (got.length)
      blocks.push({
        type: 'table',
        id: 'income',
        title: `Money received (${t.currency})`,
        columns: ['Date', 'Person', 'Amount', 'Note'],
        rows: got.map(({ l, p }) => [dmy(p.on), l.person, f(p.minor), p.note ?? '']),
        right: [2],
        note: `${got.length} payments`,
      });
  }
  return {
    title: 'Byaaz report',
    heading: `Money lent, as of ${dmy(i.today)}`,
    name: i.lender,
    generatedAt: i.now,
    filters: { ...presetFilters('me', i.today, first), range: 'custom', from: first, to: i.today, sections: [] },
    filterNotes: [`${loans.length} loan${loans.length === 1 ? '' : 's'}`, `Since ${dmy(first)}`],
    blocks,
  };
}
