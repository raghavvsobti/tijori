import { balanceBetween, settlePlans, shareOf, yourPart, type CurrencyCode, type IsoDate, type IsoDateTime, type MemberId, type Money, type SettlePlan, type SplitTransfer } from '@tijori/core';
import { linkKey, type ExpenseSource, type GroupData, type GroupKind, type GroupType, type SplitExpense, type SplitState } from './model';
import { memberForFriend } from './store';

/** Screen-ready views of SplitMoney data. All pure. Amounts are Money with signs explained on each field. */

export interface MemberView {
  id: MemberId;
  name: string;
  isMe: boolean;
  /** The friend on this phone this member is. Unset for you. */
  friendId?: string;
  /** Joined with their own sign-in. */
  joined: boolean;
  removed: boolean;
}

export interface GroupView {
  id: string;
  name: string;
  kind: GroupKind;
  type?: GroupType;
  emoji?: string;
  currency: CurrencyCode;
  simplify: boolean;
  startsOn?: IsoDate;
  endsOn?: IsoDate;
  archived: boolean;
  members: MemberView[];
  me?: MemberId;
  /** You joined by link and still need to pick your name. */
  needsClaim: boolean;
  /** Your balance per currency. Above zero: the group owes you. Zero currencies left out. */
  myNet: Money[];
  /** Settle up plans per currency, with both the simplified and the detailed list. */
  plans: SettlePlan[];
  /** The plan list this group shows by default: simplified or detailed, by its setting. */
  payments: SplitTransfer[];
  billCount: number;
  /** Time of the newest bill or payment. */
  lastAt?: IsoDateTime;
  /** Changes still only on this phone. */
  pending: number;
}

export interface FriendView {
  id: string;
  name: string;
  emoji?: string;
  joined: boolean;
  /** Per currency. Above zero: they owe you. Zero currencies left out. */
  balances: Money[];
  /** Groups you share, not counting the hidden one-to-one group. */
  groupIds: string[];
  /** The hidden one-to-one group, when there is one. */
  directGroupId?: string;
}

export interface ActivityItem {
  kind: 'expense' | 'payment';
  id: string;
  groupId: string;
  groupName: string;
  groupKind: GroupKind;
  title: string;
  at: IsoDateTime;
  currency: CurrencyCode;
  totalMinor: number;
  /** What it did to your balance, minor units. Above zero: you lent, or you paid someone. Below zero: you borrowed, or someone paid you. See `yourEffectText`. */
  yourEffect: number;
  /** Who added it. "You" for you. */
  byName: string;
  /** For payments: who paid whom. */
  fromName?: string;
  toName?: string;
  categoryId?: string;
  source?: ExpenseSource;
  /** Still only on this phone. */
  pending: boolean;
  updatedAt: number;
}

export interface Totals {
  /** Per currency, what friends owe you in all. */
  owedToYou: Money[];
  /** Per currency, what you owe friends in all, as amounts above zero. */
  youOwe: Money[];
  /** Per currency, owed to you minus you owe. */
  net: Money[];
}

const toMoney = (m: Partial<Record<CurrencyCode, number>>): Money[] =>
  (Object.entries(m) as [CurrencyCode, number][])
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([currency, minor]) => ({ minor, currency }));

const addTo = (acc: Partial<Record<CurrencyCode, number>>, c: CurrencyCode, v: number) => {
  acc[c] = (acc[c] ?? 0) + v;
};

/** The name to show for a member: "You" for you. */
export function memberName(s: SplitState, g: GroupData, id: MemberId): string {
  if (id === g.me) return 'You';
  const fid = s.links[linkKey(g.group.id, id)];
  return (fid && s.friends[fid]?.name) || g.members[id]?.name || 'Someone';
}

function plansOf(g: GroupData): SettlePlan[] {
  return settlePlans(Object.values(g.expenses), Object.values(g.payments));
}

/** Transfers that count for balances with friends: simplified or detailed, as the group is set. */
function transfersOf(g: GroupData, plans: readonly SettlePlan[]): SplitTransfer[] {
  return plans.flatMap((p) => (g.group.simplify ? p.simplified : p.detailed));
}

export function groupView(s: SplitState, id: string): GroupView | null {
  const g = s.groups[id];
  if (!g) return null;
  const plans = plansOf(g);
  const myNet: Partial<Record<CurrencyCode, number>> = {};
  if (g.me) for (const p of plans) if (p.net[g.me]) myNet[p.currency] = p.net[g.me]!;
  const times = [...Object.values(g.expenses).map((e) => e.at), ...Object.values(g.payments).map((p) => p.at)].sort();
  const members: MemberView[] = Object.values(g.members)
    .map((m) => {
      const fid = s.links[linkKey(id, m.id)];
      return { id: m.id, name: memberName(s, g, m.id), isMe: m.id === g.me, ...(fid ? { friendId: fid } : {}), joined: !!m.userId, removed: !!m.removed };
    })
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name));
  const last = times[times.length - 1];
  return {
    id,
    name: g.group.kind === 'direct' ? (members.find((m) => !m.isMe)?.name ?? g.group.name) : g.group.name,
    kind: g.group.kind,
    ...(g.group.type ? { type: g.group.type } : {}),
    ...(g.group.emoji ? { emoji: g.group.emoji } : {}),
    currency: g.group.currency,
    simplify: g.group.simplify,
    ...(g.group.startsOn ? { startsOn: g.group.startsOn } : {}),
    ...(g.group.endsOn ? { endsOn: g.group.endsOn } : {}),
    archived: !!g.group.archived,
    members,
    ...(g.me ? { me: g.me } : {}),
    needsClaim: !g.me,
    myNet: toMoney(myNet),
    plans,
    payments: transfersOf(g, plans),
    billCount: Object.keys(g.expenses).length,
    ...(last ? { lastAt: last } : {}),
    pending: Object.keys(g.dirty).length,
  };
}

/** Every group, newest activity first. Hidden one-to-one groups are left out unless `withDirect`. */
export function groupViews(s: SplitState, withDirect = false): GroupView[] {
  return Object.keys(s.groups)
    .map((id) => groupView(s, id)!)
    .filter((g) => withDirect || g.kind === 'group')
    .sort((a, b) => Number(a.archived) - Number(b.archived) || (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || a.name.localeCompare(b.name));
}

/** Every friend with what they owe you (or you owe them) across all groups. Biggest balances first. */
export function friendViews(s: SplitState): FriendView[] {
  const bal = new Map<string, Partial<Record<CurrencyCode, number>>>();
  const groups = new Map<string, Set<string>>();
  const direct = new Map<string, string>();
  for (const g of Object.values(s.groups)) {
    const plans = g.me ? plansOf(g) : [];
    const transfers = transfersOf(g, plans);
    for (const m of Object.values(g.members)) {
      const fid = s.links[linkKey(g.group.id, m.id)];
      if (!fid || !s.friends[fid]) continue;
      if (g.group.kind === 'direct') direct.set(fid, g.group.id);
      else if (!m.removed) groups.set(fid, (groups.get(fid) ?? new Set()).add(g.group.id));
      if (!g.me) continue;
      const acc = bal.get(fid) ?? {};
      for (const [c, v] of Object.entries(balanceBetween(transfers, g.me, m.id)) as [CurrencyCode, number][]) addTo(acc, c, v);
      bal.set(fid, acc);
    }
  }
  const weight = (f: FriendView) => f.balances.reduce((a, m) => a + Math.abs(m.minor), 0);
  return Object.values(s.friends)
    .map((f) => ({
      id: f.id,
      name: f.name,
      ...(f.emoji ? { emoji: f.emoji } : {}),
      joined: !!f.userId,
      balances: toMoney(bal.get(f.id) ?? {}),
      groupIds: [...(groups.get(f.id) ?? [])],
      ...(direct.has(f.id) ? { directGroupId: direct.get(f.id)! } : {}),
    }))
    .sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name));
}

/** What you are owed and what you owe, across every friend. */
export function totals(friends: readonly FriendView[]): Totals {
  const owed: Partial<Record<CurrencyCode, number>> = {};
  const owe: Partial<Record<CurrencyCode, number>> = {};
  const net: Partial<Record<CurrencyCode, number>> = {};
  for (const f of friends)
    for (const m of f.balances) {
      if (m.minor > 0) addTo(owed, m.currency, m.minor);
      else addTo(owe, m.currency, -m.minor);
      addTo(net, m.currency, m.minor);
    }
  return { owedToYou: toMoney(owed), youOwe: toMoney(owe), net: toMoney(net) };
}

/** Bills and payments, newest first. Pass a group id for one group. */
export function activity(s: SplitState, opts: { groupId?: string; friendId?: string; limit?: number } = {}): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const g of Object.values(s.groups)) {
    if (opts.groupId && g.group.id !== opts.groupId) continue;
    const fm = opts.friendId ? memberForFriend(s, g.group.id, opts.friendId) : undefined;
    if (opts.friendId && !fm) continue;
    const gname = groupView(s, g.group.id)!.name;
    const me = g.me;
    for (const e of Object.values(g.expenses)) {
      if (fm && !(fm in e.shares) && !(fm in e.paid)) continue;
      out.push({
        kind: 'expense',
        id: e.id,
        groupId: g.group.id,
        groupName: gname,
        groupKind: g.group.kind,
        title: e.title,
        at: e.at,
        currency: e.currency,
        totalMinor: e.totalMinor,
        yourEffect: me ? (e.paid[me] ?? 0) - (e.shares[me] ?? 0) : 0,
        byName: memberName(s, g, e.createdBy),
        ...(e.categoryId ? { categoryId: e.categoryId } : {}),
        ...(e.source ? { source: e.source } : {}),
        pending: !!g.dirty[`split_expense:${e.id}`],
        updatedAt: e.updatedAt,
      });
    }
    for (const p of Object.values(g.payments)) {
      if (fm && p.from !== fm && p.to !== fm) continue;
      const fromName = memberName(s, g, p.from);
      const toName = memberName(s, g, p.to);
      out.push({
        kind: 'payment',
        id: p.id,
        groupId: g.group.id,
        groupName: gname,
        groupKind: g.group.kind,
        title: `${fromName} paid ${toName === 'You' ? 'you' : toName}`,
        at: p.at,
        currency: p.currency,
        totalMinor: p.amountMinor,
        yourEffect: p.from === me ? p.amountMinor : p.to === me ? -p.amountMinor : 0,
        byName: memberName(s, g, p.createdBy),
        fromName,
        toName,
        pending: !!g.dirty[`split_payment:${p.id}`],
        updatedAt: p.updatedAt,
      });
    }
  }
  out.sort((a, b) => b.at.localeCompare(a.at) || b.updatedAt - a.updatedAt);
  return opts.limit ? out.slice(0, opts.limit) : out;
}

/** Plain words for what a bill or payment did to you: "You lent 30.00", "You borrowed 12.50", "Not involved". Amount text is given by the caller. */
export function yourEffectText(item: Pick<ActivityItem, 'kind' | 'yourEffect'>, amount: string): string {
  if (item.yourEffect === 0) return item.kind === 'payment' ? 'Not you' : 'Not involved';
  if (item.kind === 'payment') return item.yourEffect > 0 ? `You paid ${amount}` : `You got ${amount}`;
  return item.yourEffect > 0 ? `You lent ${amount}` : `You borrowed ${amount}`;
}

/** The bill linked to a ledger entry on this phone, if any. */
export function expenseForEntry(s: SplitState, entryId: string): { expense: SplitExpense; me: MemberId } | null {
  for (const g of Object.values(s.groups)) {
    if (!g.me) continue;
    for (const e of Object.values(g.expenses)) if (e.entryId === entryId && e.entryOwner === g.me) return { expense: e, me: g.me };
  }
  return null;
}

/**
 * Your real spend for a ledger entry. A card spend split with friends counts only your share.
 * Returns the entry's own money when it is not split. Reports can use this to show real spend.
 */
export function realSpend(s: SplitState, entry: { id: string; money: Money }): Money {
  const hit = expenseForEntry(s, entry.id);
  if (!hit || hit.expense.currency !== entry.money.currency || entry.money.minor >= 0) return entry.money;
  return shareOf(hit.expense, hit.me);
}

/** For a split card spend: your share and what friends owe you back. Null when the entry is not split. */
export function entrySplit(s: SplitState, entryId: string): { spent: Money; lent: Money; groupId: string; expenseId: string } | null {
  const hit = expenseForEntry(s, entryId);
  if (!hit) return null;
  return { ...yourPart(hit.expense, hit.me), groupId: hit.expense.groupId, expenseId: hit.expense.id };
}
