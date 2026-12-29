import type { CurrencyCode, Money } from '../money/money';

/**
 * SplitMoney math. Pure and integer only: every amount is in minor units (fils, paise, cents).
 * Shares always add up to the bill exactly. Leftover units go out by largest remainder, so no fil is lost or made.
 */

/** A person inside one split group. */
export type MemberId = string;
/** Minor units per member. */
export type ShareMap = Record<MemberId, number>;

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares' | 'adjust' | 'items';

/** One line of an itemized bill. `everyone` means every person in the bill's `everyone` list. */
export interface SplitItem {
  name: string;
  amountMinor: number;
  members: MemberId[] | 'everyone';
}

/** How one bill is shared. */
export type SplitSpec =
  /** Same amount for each chosen person. */
  | { type: 'equal'; members: MemberId[] }
  /** Exact amount per person. Must add up to the bill. */
  | { type: 'exact'; amounts: ShareMap }
  /** Percent per person, decimals allowed. Must add up to 100. */
  | { type: 'percent'; percents: Record<MemberId, number> }
  /** Weights: 2 shares pays twice 1 share. */
  | { type: 'shares'; shares: Record<MemberId, number> }
  /** Equal split, then plus or minus a fixed amount per person (minor units). */
  | { type: 'adjust'; members: MemberId[]; adjustments: ShareMap }
  /** Itemized bill. Tax, tip and discount are spread by each person's item total. */
  | { type: 'items'; items: SplitItem[]; everyone: MemberId[]; taxMinor?: number; tipMinor?: number; discountMinor?: number };

export type SplitResult = { ok: true; shares: ShareMap } | { ok: false; error: string };

const fail = (error: string): SplitResult => ({ ok: false, error });
const amt = (minor: number): string => (minor / 100).toFixed(2);
const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n);

/**
 * Splits `total` by weights with largest remainder. Ties go to the earlier person.
 * Zero weights get zero. Works for negative totals too. Weights must not all be zero.
 */
export function shareByWeights(total: number, weights: readonly number[]): number[] {
  const weight = weights.reduce((a, w) => a + w, 0);
  if (!(weight > 0) || weights.some((w) => !(w >= 0))) throw new RangeError('weights must be zero or more, with at least one above zero');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = weights.map((w) => (abs * w) / weight);
  const out = raw.map(Math.floor);
  let left = abs - out.reduce((a, f) => a + f, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((x, y) => y.frac - x.frac || x.i - y.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (weights[i] === 0) continue;
    out[i] = out[i]! + 1;
    left--;
  }
  return out.map((v) => sign * v || 0);
}

const unique = (ids: readonly MemberId[]): MemberId[] => [...new Set(ids)];

function byWeights(total: number, map: Record<MemberId, number>): ShareMap {
  const ids = Object.keys(map);
  const parts = shareByWeights(
    total,
    ids.map((id) => map[id]!),
  );
  const out: ShareMap = {};
  ids.forEach((id, i) => (out[id] = parts[i]!));
  return out;
}

function equalOf(total: number, members: readonly MemberId[]): ShareMap {
  return byWeights(total, Object.fromEntries(unique(members).map((m) => [m, 1])));
}

/** The shares of one bill. `total` is the bill in minor units, above zero. */
export function splitShares(total: number, spec: SplitSpec): SplitResult {
  if (!isWhole(total) || total <= 0) return fail('Enter an amount above zero.');
  switch (spec.type) {
    case 'equal': {
      const ids = unique(spec.members);
      if (!ids.length) return fail('Pick at least one person.');
      return { ok: true, shares: equalOf(total, ids) };
    }
    case 'exact': {
      const ids = Object.keys(spec.amounts);
      if (!ids.length) return fail('Pick at least one person.');
      if (ids.some((id) => !isWhole(spec.amounts[id]) || spec.amounts[id]! < 0)) return fail('Each amount must be zero or more.');
      const s = ids.reduce((a, id) => a + spec.amounts[id]!, 0);
      if (s !== total) return fail(`Amounts add up to ${amt(s)}, not ${amt(total)}.`);
      return { ok: true, shares: { ...spec.amounts } };
    }
    case 'percent': {
      const ids = Object.keys(spec.percents);
      if (!ids.length) return fail('Pick at least one person.');
      if (ids.some((id) => !(spec.percents[id]! >= 0) || !Number.isFinite(spec.percents[id]))) return fail('Each percent must be zero or more.');
      const s = ids.reduce((a, id) => a + spec.percents[id]!, 0);
      if (Math.abs(s - 100) > 1e-6) return fail(`Percents add up to ${Math.round(s * 1000) / 1000}, not 100.`);
      return { ok: true, shares: byWeights(total, spec.percents) };
    }
    case 'shares': {
      const ids = Object.keys(spec.shares);
      if (ids.some((id) => !(spec.shares[id]! >= 0) || !Number.isFinite(spec.shares[id]))) return fail('Each share must be zero or more.');
      if (!ids.some((id) => spec.shares[id]! > 0)) return fail('Give at least one person a share.');
      return { ok: true, shares: byWeights(total, spec.shares) };
    }
    case 'adjust': {
      const ids = unique([...spec.members, ...Object.keys(spec.adjustments)]);
      if (!ids.length) return fail('Pick at least one person.');
      if (Object.values(spec.adjustments).some((a) => !isWhole(a))) return fail('Each change must be a whole amount.');
      const extra = Object.values(spec.adjustments).reduce((a, v) => a + v, 0);
      const rest = total - extra;
      if (rest < 0) return fail('The changes are more than the bill.');
      const base = equalOf(rest, ids);
      const shares: ShareMap = {};
      for (const id of ids) shares[id] = base[id]! + (spec.adjustments[id] ?? 0);
      if (Object.values(shares).some((v) => v < 0)) return fail('A change makes someone pay less than zero.');
      return { ok: true, shares };
    }
    case 'items':
      return itemShares(total, spec);
  }
}

function itemShares(total: number, spec: Extract<SplitSpec, { type: 'items' }>): SplitResult {
  const tax = spec.taxMinor ?? 0;
  const tip = spec.tipMinor ?? 0;
  const discount = spec.discountMinor ?? 0;
  if (![tax, tip, discount].every((v) => isWhole(v) && v >= 0)) return fail('Tax, tip and discount must be zero or more.');
  if (!spec.items.length) return fail('Add at least one item.');
  const everyone = unique(spec.everyone);
  const sub: ShareMap = {};
  const order: MemberId[] = [];
  const touch = (id: MemberId) => {
    if (!(id in sub)) {
      sub[id] = 0;
      order.push(id);
    }
  };
  for (const id of everyone) touch(id);
  let itemsTotal = 0;
  for (const item of spec.items) {
    if (!isWhole(item.amountMinor) || item.amountMinor < 0) return fail(`Enter a price for ${item.name || 'each item'}.`);
    const who = item.members === 'everyone' ? everyone : unique(item.members);
    if (!who.length) return fail(`Pick who had ${item.name || 'each item'}.`);
    itemsTotal += item.amountMinor;
    const part = equalOf(item.amountMinor, who);
    for (const id of who) {
      touch(id);
      sub[id]! += part[id]!;
    }
  }
  const expected = itemsTotal + tax + tip - discount;
  if (expected !== total) return fail(`Items, tax and tip come to ${amt(expected)}, not ${amt(total)}.`);
  const extras = tax + tip - discount;
  const shares: ShareMap = { ...sub };
  if (extras !== 0) {
    const weights = order.map((id) => sub[id]!);
    const parts = weights.some((w) => w > 0)
      ? shareByWeights(extras, weights)
      : shareByWeights(
          extras,
          order.map(() => 1),
        );
    order.forEach((id, i) => (shares[id] = sub[id]! + parts[i]!));
  }
  return { ok: true, shares };
}

/** Checks who paid. Each amount zero or more, and together exactly the bill. Null when fine. */
export function paidError(total: number, paid: ShareMap): string | null {
  const ids = Object.keys(paid);
  if (!ids.length) return 'Pick who paid.';
  if (ids.some((id) => !isWhole(paid[id]) || paid[id]! < 0)) return 'Each paid amount must be zero or more.';
  const s = ids.reduce((a, id) => a + paid[id]!, 0);
  if (s !== total) return `Paid amounts add up to ${amt(s)}, not ${amt(total)}.`;
  return null;
}

/** The parts of a bill that matter for balances. */
export interface SplitLedgerExpense {
  id: string;
  currency: CurrencyCode;
  totalMinor: number;
  /** Who paid how much. Adds up to the total. */
  paid: ShareMap;
  /** Who owes how much. Adds up to the total. */
  shares: ShareMap;
}

/** Money one person gave another to settle up. */
export interface SplitLedgerPayment {
  id: string;
  currency: CurrencyCode;
  from: MemberId;
  to: MemberId;
  amountMinor: number;
}

/** One payment to make or one debt: `from` pays `to`. */
export interface SplitTransfer {
  from: MemberId;
  to: MemberId;
  currency: CurrencyCode;
  amountMinor: number;
}

/** Net balance per person, by currency. Above zero: others owe them. Below zero: they owe. */
export type NetByCurrency = Partial<Record<CurrencyCode, ShareMap>>;

const bump = (m: ShareMap, id: MemberId, by: number) => {
  m[id] = (m[id] ?? 0) + by;
};

/** Net balance of every person, kept apart by currency. Each currency adds up to zero. */
export function netBalances(expenses: readonly SplitLedgerExpense[], payments: readonly SplitLedgerPayment[]): NetByCurrency {
  const out: NetByCurrency = {};
  const of = (c: CurrencyCode): ShareMap => (out[c] ??= {});
  for (const e of expenses) {
    const m = of(e.currency);
    for (const [id, v] of Object.entries(e.paid)) bump(m, id, v);
    for (const [id, v] of Object.entries(e.shares)) bump(m, id, -v);
  }
  for (const p of payments) {
    const m = of(p.currency);
    bump(m, p.from, p.amountMinor);
    bump(m, p.to, -p.amountMinor);
  }
  return out;
}

const byAmountThenId = (a: [MemberId, number], b: [MemberId, number]) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/** Up to this many people with a balance, the best split into groups is worked out exactly. */
const EXACT_PEOPLE = 14;

/**
 * Splits people into as many groups as possible whose balances add up to zero. Each group settles inside itself
 * with one payment less than it has people, so more groups means fewer payments.
 */
function zeroGroups(net: ShareMap): ShareMap[] {
  const people = Object.entries(net)
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const n = people.length;
  if (n > EXACT_PEOPLE) return [net];
  const size = 1 << n;
  const sum = new Array<number>(size).fill(0);
  const groups = new Array<number>(size).fill(0);
  const last = new Array<number>(size).fill(0);
  for (let set = 1; set < size; set++) {
    let best = -1;
    for (let i = 0; i < n; i++) {
      if (!(set & (1 << i))) continue;
      const rest = set ^ (1 << i);
      sum[set] = sum[rest]! + people[i]![1];
      if (groups[rest]! > best) {
        best = groups[rest]!;
        last[set] = i;
      }
    }
    groups[set] = best + (sum[set] === 0 ? 1 : 0);
  }
  const out: ShareMap[] = [];
  let group: ShareMap = {};
  for (let set = size - 1; set > 0; set ^= 1 << last[set]!) {
    if (sum[set] === 0 && Object.keys(group).length) {
      out.push(group);
      group = {};
    }
    const [id, v] = people[last[set]!]!;
    group[id] = v;
  }
  if (Object.keys(group).length) out.push(group);
  return out;
}

/** The fewest payments that clear every balance in one currency. No money moves that does not have to. */
export function simplifyDebts(net: ShareMap, currency: CurrencyCode): SplitTransfer[] {
  return zeroGroups(net)
    .flatMap((g) => settleGroup(g, currency))
    .sort((x, y) => y.amountMinor - x.amountMinor || (x.from < y.from ? -1 : x.from > y.from ? 1 : 0));
}

/** First pairs people whose amounts match exactly, then always the biggest debtor pays the biggest creditor. */
function settleGroup(net: ShareMap, currency: CurrencyCode): SplitTransfer[] {
  const owed = new Map<MemberId, number>();
  const owes = new Map<MemberId, number>();
  for (const [id, v] of Object.entries(net)) {
    if (v > 0) owed.set(id, v);
    else if (v < 0) owes.set(id, -v);
  }
  const out: SplitTransfer[] = [];
  // Exact matches first: one payment clears two people.
  for (const [d, dv] of [...owes].sort(byAmountThenId)) {
    const c = [...owed].sort(byAmountThenId).find(([, cv]) => cv === dv);
    if (!c) continue;
    out.push({ from: d, to: c[0], currency, amountMinor: dv });
    owes.delete(d);
    owed.delete(c[0]);
  }
  while (owes.size && owed.size) {
    const [d, dv] = [...owes].sort(byAmountThenId)[0]!;
    const [c, cv] = [...owed].sort(byAmountThenId)[0]!;
    const x = Math.min(dv, cv);
    out.push({ from: d, to: c, currency, amountMinor: x });
    if (dv === x) owes.delete(d);
    else owes.set(d, dv - x);
    if (cv === x) owed.delete(c);
    else owed.set(c, cv - x);
  }
  return out;
}

/**
 * Who owes whom without simplifying, by currency. In each bill the people who paid less than their share
 * owe the people who paid more. Payments then reduce what one person owes the other. Pairs are netted.
 */
export function pairwiseDebts(expenses: readonly SplitLedgerExpense[], payments: readonly SplitLedgerPayment[]): SplitTransfer[] {
  const debt = new Map<string, number>(); // currency|from|to
  const add = (c: CurrencyCode, from: MemberId, to: MemberId, v: number) => {
    if (from === to || v === 0) return;
    const k = `${c}|${from}|${to}`;
    debt.set(k, (debt.get(k) ?? 0) + v);
  };
  for (const e of expenses) {
    const net: ShareMap = {};
    for (const [id, v] of Object.entries(e.paid)) bump(net, id, v);
    for (const [id, v] of Object.entries(e.shares)) bump(net, id, -v);
    const ids = Object.keys(net).sort();
    const creditors = ids.filter((id) => net[id]! > 0).map((id) => ({ id, left: net[id]! }));
    const debtors = ids.filter((id) => net[id]! < 0).map((id) => ({ id, left: -net[id]! }));
    // Fill in order. Exact both ways: each debtor pays all they owe, each creditor gets all they are owed.
    let ci = 0;
    for (const d of debtors) {
      while (d.left > 0 && ci < creditors.length) {
        const c = creditors[ci]!;
        const x = Math.min(d.left, c.left);
        add(e.currency, d.id, c.id, x);
        d.left -= x;
        c.left -= x;
        if (c.left === 0) ci++;
      }
    }
  }
  for (const p of payments) add(p.currency, p.to, p.from, p.amountMinor);
  const out: SplitTransfer[] = [];
  const seen = new Set<string>();
  for (const [k, v] of debt) {
    const [c, a, b] = k.split('|') as [CurrencyCode, MemberId, MemberId];
    const pair = `${c}|${a < b ? a : b}|${a < b ? b : a}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    const back = debt.get(`${c}|${b}|${a}`) ?? 0;
    const n = v - back;
    if (n > 0) out.push({ from: a, to: b, currency: c, amountMinor: n });
    else if (n < 0) out.push({ from: b, to: a, currency: c, amountMinor: -n });
  }
  return out.sort((x, y) => (x.currency < y.currency ? -1 : x.currency > y.currency ? 1 : y.amountMinor - x.amountMinor || (x.from < y.from ? -1 : 1)));
}

/** Settle up view for one currency of a group. */
export interface SettlePlan {
  currency: CurrencyCode;
  net: ShareMap;
  /** Fewest payments. */
  simplified: SplitTransfer[];
  /** Pairwise, as the bills were. */
  detailed: SplitTransfer[];
  /** How many payments the simplified plan saves. */
  saved: number;
}

/** Settle up plans, one per currency that still has money owed. */
export function settlePlans(expenses: readonly SplitLedgerExpense[], payments: readonly SplitLedgerPayment[]): SettlePlan[] {
  const nets = netBalances(expenses, payments);
  const detailedAll = pairwiseDebts(expenses, payments);
  const out: SettlePlan[] = [];
  for (const currency of Object.keys(nets).sort() as CurrencyCode[]) {
    const net = nets[currency]!;
    if (Object.values(net).every((v) => v === 0)) continue;
    const detailed = detailedAll.filter((t) => t.currency === currency);
    let simplified = simplifyDebts(net, currency);
    // Only a very big group can end up here: smaller ones always get the fewest payments.
    if (simplified.length > detailed.length) simplified = detailed;
    out.push({ currency, net, simplified, detailed, saved: detailed.length - simplified.length });
  }
  return out;
}

/** What `a` and `b` owe each other in a list of transfers, by currency. Above zero: `b` owes `a`. */
export function balanceBetween(transfers: readonly SplitTransfer[], a: MemberId, b: MemberId): Partial<Record<CurrencyCode, number>> {
  const out: Partial<Record<CurrencyCode, number>> = {};
  for (const t of transfers) {
    if (t.from === b && t.to === a) out[t.currency] = (out[t.currency] ?? 0) + t.amountMinor;
    else if (t.from === a && t.to === b) out[t.currency] = (out[t.currency] ?? 0) - t.amountMinor;
  }
  return out;
}

/** One person's share of a bill, as money they spent (zero or less). Zero when they had no part. */
export function shareOf(expense: SplitLedgerExpense, member: MemberId): Money {
  return { minor: -(expense.shares[member] ?? 0) || 0, currency: expense.currency };
}

/**
 * For a card spend linked to a bill you paid: how much is really yours and how much others owe you back.
 * `spent` is your own share (zero or less). `lent` is what others owe you for this bill.
 */
export function yourPart(expense: SplitLedgerExpense, me: MemberId): { spent: Money; lent: Money } {
  const mine = expense.shares[me] ?? 0;
  const paid = expense.paid[me] ?? 0;
  return { spent: { minor: -mine || 0, currency: expense.currency }, lent: { minor: Math.max(0, paid - mine), currency: expense.currency } };
}
