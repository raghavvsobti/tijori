import { paidError, shareByWeights, splitShares, type CurrencyCode, type ShareMap, type SplitSpec, type SplitType } from '@tijori/core';
import { tryParseAmount } from '../amount';
import { ME, FRIEND, type ExpenseInput } from './store';
import type { SplitExpense } from './model';
import type { ParsedBill } from './bill-items';

/**
 * The state of the add-bill sheet and what it means. Pure: the sheet keeps a Draft, calls evaluate() on every
 * change, and shows the per-person result, what is left to assign and the first plain error.
 * People are keyed by member id in a group, or by ME and FRIEND for a bill with one friend.
 */

export interface DraftPerson {
  key: string;
  name: string;
  isMe: boolean;
}

export interface DraftItem {
  id: string;
  name: string;
  priceText: string;
  who: string[] | 'everyone';
}

export interface Draft {
  currency: CurrencyCode;
  amountText: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  type: SplitType;
  /** Who is in the split. Everyone starts in. */
  included: string[];
  exact: Record<string, string>;
  percent: Record<string, string>;
  shares: Record<string, string>;
  adjust: Record<string, string>;
  items: DraftItem[];
  tax: string;
  tip: string;
  discount: string;
  /** One person who paid it all, or 'multi' to give amounts. */
  payer: string;
  payers: Record<string, string>;
}

export const MULTI = 'multi';

export function newDraft(people: readonly DraftPerson[], opts: { currency: CurrencyCode; date: string }): Draft {
  const me = people.find((p) => p.isMe)?.key ?? people[0]?.key ?? ME;
  return {
    currency: opts.currency,
    amountText: '',
    title: '',
    date: opts.date,
    type: 'equal',
    included: people.map((p) => p.key),
    exact: {},
    percent: {},
    shares: {},
    adjust: {},
    items: [],
    tax: '',
    tip: '',
    discount: '',
    payer: me,
    payers: {},
  };
}

export interface Evaluation {
  /** The bill in minor units. Zero when not yet a good amount. */
  totalMinor: number;
  /** What each person owes. Best guess even when the split is not done yet. */
  perPerson: ShareMap;
  /** Exact and multiple payers: bill minus what is assigned. Above zero: still to give out. Null when not used. */
  leftMinor: number | null;
  /** Percent: 100 minus what is assigned. Null when not used. */
  leftPercent: number | null;
  /** Who paid, in the paid-map form the store takes. */
  paid: ShareMap | 'me' | null;
  /** Paid amounts left to give out when there are several payers. */
  paidLeftMinor: number | null;
  spec: SplitSpec | null;
  /** The first thing to fix, in plain words. Null when the bill can be saved. */
  error: string | null;
  ready: boolean;
}

const nameOf = (people: readonly DraftPerson[], key: string) => people.find((p) => p.key === key)?.name ?? 'someone';

/** Amount text in minor units: empty is zero, null is not an amount. A leading + or - is read when `signed`. */
export function minorOf(text: string, currency: CurrencyCode, signed = false): number | null {
  let t = text.trim();
  if (!t) return 0;
  let sign = 1;
  if (signed && /^[+-]/.test(t)) {
    sign = t.startsWith('-') ? -1 : 1;
    t = t.slice(1).trim();
    if (!t) return 0;
  }
  const m = tryParseAmount(t, currency);
  return m ? sign * m.minor : null;
}

const numberOf = (text: string): number | null => {
  const t = text.trim().replace(/,/g, '');
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** The minor units of an items bill: items plus tax and service, minus discount. Null when a price is not a number. */
export function itemsTotal(d: Draft): number | null {
  let sum = 0;
  for (const i of d.items) {
    if (!i.name.trim() && !i.priceText.trim()) continue;
    const m = minorOf(i.priceText, d.currency);
    if (m === null) return null;
    sum += m;
  }
  const extras = [minorOf(d.tax, d.currency), minorOf(d.tip, d.currency), minorOf(d.discount, d.currency)];
  if (extras.some((x) => x === null)) return null;
  return sum + extras[0]! + extras[1]! - extras[2]!;
}

/** The bill as a number of minor units. Zero when the text is not an amount. In items mode it comes from the items. */
export function totalOf(d: Draft): number {
  if (d.type === 'items') return Math.max(0, itemsTotal(d) ?? 0);
  return minorOf(d.amountText, d.currency) ?? 0;
}

export function evaluate(d: Draft, people: readonly DraftPerson[]): Evaluation {
  const keys = people.map((p) => p.key);
  const inc = d.included.filter((k) => keys.includes(k));
  const total = totalOf(d);
  const out: Evaluation = { totalMinor: total, perPerson: {}, leftMinor: null, leftPercent: null, paid: null, paidLeftMinor: null, spec: null, error: null, ready: false };
  const problems: string[] = [];
  const badAmount = d.type === 'items' ? itemsTotal(d) === null : d.amountText.trim() !== '' && minorOf(d.amountText, d.currency) === null;
  if (badAmount) problems.push('Enter an amount like 95 or 1,250.50.');
  else if (total <= 0 && d.type !== 'items') problems.push('Enter an amount above zero.');

  // The split.
  let spec: SplitSpec | null = null;
  switch (d.type) {
    case 'equal':
      spec = { type: 'equal', members: inc };
      break;
    case 'exact': {
      const amounts: ShareMap = {};
      let sum = 0;
      for (const k of inc) {
        const m = minorOf(d.exact[k] ?? '', d.currency);
        if (m === null) problems.push(`Check the amount for ${nameOf(people, k)}.`);
        amounts[k] = m ?? 0;
        sum += m ?? 0;
      }
      out.perPerson = amounts;
      out.leftMinor = total - sum;
      spec = { type: 'exact', amounts };
      break;
    }
    case 'percent': {
      const percents: Record<string, number> = {};
      let sum = 0;
      for (const k of inc) {
        const n = numberOf(d.percent[k] ?? '');
        if (n === null || n < 0) problems.push(`Check the percent for ${nameOf(people, k)}.`);
        percents[k] = n !== null && n >= 0 ? n : 0;
        sum += percents[k]!;
      }
      out.leftPercent = Math.round((100 - sum) * 1000) / 1000;
      spec = { type: 'percent', percents };
      if (sum > 0 && total > 0) {
        const parts = shareByWeights(
          total,
          inc.map((k) => percents[k]!),
        );
        inc.forEach((k, i) => (out.perPerson[k] = parts[i]!));
      }
      break;
    }
    case 'shares': {
      const shares: Record<string, number> = {};
      for (const k of inc) {
        const n = numberOf(d.shares[k] ?? '1');
        if (n === null || n < 0) problems.push(`Check the shares for ${nameOf(people, k)}.`);
        shares[k] = n !== null && n >= 0 ? n : 0;
      }
      spec = { type: 'shares', shares };
      break;
    }
    case 'adjust': {
      const adjustments: ShareMap = {};
      for (const k of inc) {
        const m = minorOf(d.adjust[k] ?? '', d.currency, true);
        if (m === null) problems.push(`Check the change for ${nameOf(people, k)}.`);
        if (m) adjustments[k] = m;
      }
      spec = { type: 'adjust', members: inc, adjustments };
      break;
    }
    case 'items': {
      const items: Extract<SplitSpec, { type: 'items' }>['items'] = [];
      for (const i of d.items) {
        if (!i.name.trim() && !i.priceText.trim()) continue;
        const m = minorOf(i.priceText, d.currency);
        if (m === null || m <= 0) {
          problems.push(`Enter a price for ${i.name.trim() || 'each item'}.`);
          continue;
        }
        const who = i.who === 'everyone' ? 'everyone' : i.who.filter((k) => inc.includes(k));
        if (who !== 'everyone' && !who.length) problems.push(`Pick who had ${i.name.trim() || 'each item'}.`);
        items.push({ name: i.name.trim() || 'Item', amountMinor: m, members: who });
      }
      const tax = minorOf(d.tax, d.currency) ?? 0;
      const tip = minorOf(d.tip, d.currency) ?? 0;
      const discount = minorOf(d.discount, d.currency) ?? 0;
      spec = { type: 'items', items, everyone: inc, ...(tax ? { taxMinor: tax } : {}), ...(tip ? { tipMinor: tip } : {}), ...(discount ? { discountMinor: discount } : {}) };
      break;
    }
  }
  if (d.type === 'items' && !badAmount && total <= 0) problems.push('Add an item with a price.');
  if (!inc.length && d.type !== 'items') problems.push('Pick at least one person.');

  if (spec && total > 0) {
    const r = splitShares(total, spec);
    if (r.ok) out.perPerson = r.shares;
    else if (!problems.length) problems.push(r.error);
  }
  out.spec = spec;

  // Who paid.
  if (d.payer === MULTI) {
    const paid: ShareMap = {};
    let sum = 0;
    for (const k of keys) {
      const m = minorOf(d.payers[k] ?? '', d.currency);
      if (m === null) problems.push(`Check what ${nameOf(people, k)} paid.`);
      if (m) paid[k] = m;
      sum += m ?? 0;
    }
    out.paidLeftMinor = total - sum;
    if (total > 0) {
      const pe = paidError(total, paid);
      if (pe && !problems.length) problems.push(pe.startsWith('Pick') ? 'Say who paid.' : `${pe.replace('Paid amounts', 'What was paid')}`);
    }
    out.paid = paid;
  } else {
    const payer = keys.includes(d.payer) ? d.payer : (people.find((p) => p.isMe)?.key ?? keys[0] ?? ME);
    out.paid = people.find((p) => p.key === payer)?.isMe ? 'me' : { [payer]: total };
  }

  if (!d.title.trim()) problems.push('Add a title.');
  out.error = problems[0] ?? null;
  out.ready = out.error === null;
  return out;
}

/** The bill, ready for addExpense or editExpense. Null when something is not right yet (see evaluate). */
export function toInput(d: Draft, people: readonly DraftPerson[], at: string): Omit<ExpenseInput, 'groupId' | 'friendId'> | null {
  const ev = evaluate(d, people);
  if (!ev.ready || !ev.spec || !ev.paid) return null;
  return { title: d.title.trim(), currency: d.currency, totalMinor: ev.totalMinor, paid: ev.paid, split: ev.spec, at };
}

/** `2026-12-21` and the time now, or noon for another day: how a ledger time is stored. */
export function atFor(date: string, nowLocalText: string): string {
  return date === nowLocalText.slice(0, 10) ? nowLocalText : `${date}T12:00`;
}

const fixed = (minor: number): string => (minor / 100).toFixed(2);

/** Whole percents that add up to 100: 33.33, 33.33, 33.34. */
export function evenPercents(keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!keys.length) return out;
  const each = Math.floor(10000 / keys.length) / 100;
  let used = 0;
  keys.forEach((k, i) => {
    const v = i === keys.length - 1 ? Math.round((100 - used) * 100) / 100 : each;
    used += v;
    out[k] = String(v);
  });
  return out;
}

/**
 * Changes the split type and carries over what the person has so far, so the screen never starts from empty:
 * exact starts at today's shares, percent at today's shares as percents, shares at 1 each.
 */
export function switchType(d: Draft, people: readonly DraftPerson[], to: SplitType): Draft {
  if (to === d.type) return d;
  const ev = evaluate(d, people);
  const inc = d.included.length ? d.included : people.map((p) => p.key);
  const next: Draft = { ...d, type: to, included: inc };
  const shares = ev.perPerson;
  const total = Object.values(shares).reduce((a, v) => a + v, 0);
  if (to === 'exact') {
    next.exact = total > 0 && total === ev.totalMinor ? Object.fromEntries(inc.map((k) => [k, fixed(shares[k] ?? 0)])) : {};
  } else if (to === 'percent') {
    next.percent = total > 0 && total === ev.totalMinor ? percentsOf(inc, shares, total) : evenPercents(inc);
  } else if (to === 'shares') {
    next.shares = Object.fromEntries(inc.map((k) => [k, '1']));
  } else if (to === 'items') {
    if (!next.items.length) next.items = [{ id: 'i1', name: '', priceText: ev.totalMinor && d.type !== 'items' ? '' : '', who: 'everyone' }];
  }
  if (d.type === 'items' && to !== 'items' && !d.amountText.trim() && ev.totalMinor > 0) next.amountText = fixed(ev.totalMinor);
  return next;
}

/** Percents (2 decimals) that follow the shares and add up to 100, the last person taking the remainder. */
function percentsOf(keys: readonly string[], shares: ShareMap, total: number): Record<string, string> {
  const out: Record<string, string> = {};
  let used = 0;
  keys.forEach((k, i) => {
    const v = i === keys.length - 1 ? Math.round((100 - used) * 100) / 100 : Math.round(((shares[k] ?? 0) / total) * 10000) / 100;
    used += v;
    out[k] = String(v);
  });
  return out;
}

/** Fills a new draft from how this group usually splits: the people and the type. Exact, adjust and items are not repeated. */
export function applyHabit(d: Draft, people: readonly DraftPerson[], habit: { memberIds: readonly string[]; splitType: SplitType }): Draft {
  const keys = people.map((p) => p.key);
  const included = habit.memberIds.filter((k) => keys.includes(k));
  if (!included.length) return d;
  const next: Draft = { ...d, included };
  if (habit.splitType === 'shares') {
    next.type = 'shares';
    next.shares = Object.fromEntries(included.map((k) => [k, '1']));
  } else if (habit.splitType === 'percent') {
    next.type = 'percent';
    next.percent = evenPercents(included);
  }
  return next;
}

/** A saved bill back as a draft, to edit it. */
export function draftFromExpense(e: SplitExpense, people: readonly DraftPerson[]): Draft {
  const keys = people.map((p) => p.key);
  const base = newDraft(people, { currency: e.currency, date: e.at.slice(0, 10) });
  const d: Draft = { ...base, amountText: fixed(e.totalMinor), title: e.title, type: e.split.type };
  const only = (ids: readonly string[]) => ids.filter((k) => keys.includes(k));
  const s = e.split;
  switch (s.type) {
    case 'equal':
      d.included = only(s.members);
      break;
    case 'exact':
      d.included = only(Object.keys(s.amounts));
      d.exact = Object.fromEntries(Object.entries(s.amounts).map(([k, v]) => [k, fixed(v)]));
      break;
    case 'percent':
      d.included = only(Object.keys(s.percents));
      d.percent = Object.fromEntries(Object.entries(s.percents).map(([k, v]) => [k, String(v)]));
      break;
    case 'shares':
      d.included = only(Object.keys(s.shares));
      d.shares = Object.fromEntries(Object.entries(s.shares).map(([k, v]) => [k, String(v)]));
      break;
    case 'adjust':
      d.included = only(s.members);
      d.adjust = Object.fromEntries(Object.entries(s.adjustments).map(([k, v]) => [k, `${v > 0 ? '+' : ''}${fixed(v)}`]));
      break;
    case 'items':
      d.included = only(s.everyone);
      d.items = s.items.map((i, n) => ({ id: `i${n + 1}`, name: i.name, priceText: fixed(i.amountMinor), who: i.members === 'everyone' ? 'everyone' : only(i.members) }));
      d.tax = s.taxMinor ? fixed(s.taxMinor) : '';
      d.tip = s.tipMinor ? fixed(s.tipMinor) : '';
      d.discount = s.discountMinor ? fixed(s.discountMinor) : '';
      break;
  }
  const payerKeys = Object.keys(e.paid).filter((k) => (e.paid[k] ?? 0) > 0);
  if (payerKeys.length === 1 && keys.includes(payerKeys[0]!)) d.payer = payerKeys[0]!;
  else if (payerKeys.length > 1) {
    d.payer = MULTI;
    d.payers = Object.fromEntries(payerKeys.map((k) => [k, fixed(e.paid[k]!)]));
  }
  return d;
}

/** The person keys for a bill with one friend. */
export const friendPeople = (friendName: string): DraftPerson[] => [
  { key: ME, name: 'You', isMe: true },
  { key: FRIEND, name: friendName, isMe: false },
];

/** Starts a new draft for other people, keeping what was typed: amount, title, date, currency and the total. */
export function retarget(d: Draft, people: readonly DraftPerson[]): Draft {
  const fresh = newDraft(people, { currency: d.currency, date: d.date });
  const type = d.type === 'items' ? 'items' : 'equal';
  return {
    ...fresh,
    title: d.title,
    amountText: d.amountText,
    type,
    items: d.items.map((i) => ({ ...i, who: 'everyone' as const })),
    tax: d.tax,
    tip: d.tip,
    discount: d.discount,
  };
}

/** Fills the draft from a scanned bill: its lines become items, shared by everyone until the person picks who had what. */
export function applyBill(d: Draft, bill: ParsedBill, merchant?: string): Draft {
  const fixedText = (m: number | undefined) => (m ? fixed(m) : '');
  const items = bill.items.map((i, n) => ({ id: `s${n + 1}`, name: i.name, priceText: fixed(i.amountMinor), who: 'everyone' as const }));
  if (!items.length) return merchant && !d.title.trim() ? { ...d, title: merchant } : d;
  return { ...d, type: 'items', items, tax: fixedText(bill.taxMinor), tip: fixedText(bill.tipMinor), discount: fixedText(bill.discountMinor), title: d.title.trim() ? d.title : (merchant ?? d.title) };
}
