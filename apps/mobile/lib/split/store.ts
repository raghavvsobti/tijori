import { balanceBetween, netBalances, paidError, settlePlans, splitShares, type CurrencyCode, type IsoDate, type IsoDateTime, type MemberId, type ShareMap, type SplitSpec } from '@tijori/core';
import type { Settings } from '@tijori/capture';
import { readJson, writeJson } from '../persisted';
import { emptyState, linkKey, recKey, type ExpenseSource, type Friend, type GroupData, type GroupType, type RecKind, type SplitExpense, type SplitGroup, type SplitMember, type SplitPayment, type SplitState } from './model';

/** Where SplitMoney keeps its data on this phone. Not shared with the family Tijori. */
export const SPLIT_KEY = 'splitData';

export const loadSplit = (settings: Settings): SplitState => {
  const s = readJson<SplitState | null>(settings, SPLIT_KEY, null);
  return s && s.v === 1 && s.groups ? { ...emptyState(), ...s } : emptyState();
};
export const saveSplit = (settings: Settings, s: SplitState): void => writeJson(settings, SPLIT_KEY, s);

/** A change the person cannot make, in plain words for the screen. */
export class SplitError extends Error {}

/** What every change needs: the time, new ids, and who is making it. */
export interface Ctx {
  /** Milliseconds since 1970. */
  now: number;
  /** Local time, YYYY-MM-DDTHH:mm. */
  local: IsoDateTime;
  newId: (prefix: string) => string;
  /** The name to use for you in new groups. */
  myName: string;
  /** Your cloud user id, when signed in. */
  userId?: string;
}

/** In bills and payments, these stand for you and, in a bill with one friend, for that friend. */
export const ME = '@me';
export const FRIEND = '@friend';

const clone = (s: SplitState): SplitState => JSON.parse(JSON.stringify(s)) as SplitState;

function groupOf(s: SplitState, groupId: string): GroupData {
  const g = s.groups[groupId];
  if (!g) throw new SplitError('This group is not on this phone.');
  return g;
}

function mine(g: GroupData): MemberId {
  if (!g.me) throw new SplitError('Pick your name in this group first.');
  return g.me;
}

function touch(g: GroupData, kind: RecKind, id: string): void {
  g.dirty[recKey(kind, id)] = true;
  delete g.tombs[recKey(kind, id)];
}

function tomb(g: GroupData, kind: RecKind, id: string, now: number): void {
  g.tombs[recKey(kind, id)] = now;
  g.dirty[recKey(kind, id)] = true;
}

const clean = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, 60);

function newMember(ctx: Ctx, groupId: string, name: string, by: MemberId | undefined, userId?: string): SplitMember {
  return { id: ctx.newId('mem'), groupId, name: clean(name) || 'Friend', ...(userId ? { userId } : {}), updatedAt: ctx.now, ...(by ? { updatedBy: by } : {}) };
}

/** Adds a friend by name only. They can join later by link and claim this name. */
export function addFriend(s0: SplitState, ctx: Ctx, name: string, emoji?: string): { state: SplitState; friendId: string } {
  const n = clean(name);
  if (!n) throw new SplitError('Enter a name.');
  const s = clone(s0);
  const id = ctx.newId('fr');
  s.friends[id] = { id, name: n, ...(emoji ? { emoji } : {}), createdAt: ctx.local };
  return { state: s, friendId: id };
}

/** Renames a friend on this phone only. */
export function renameFriend(s0: SplitState, friendId: string, name: string): SplitState {
  const n = clean(name);
  if (!n) throw new SplitError('Enter a name.');
  const s = clone(s0);
  const f = s.friends[friendId];
  if (!f) throw new SplitError('This friend is not on this phone.');
  f.name = n;
  return s;
}

export interface GroupInput {
  name: string;
  type?: GroupType;
  emoji?: string;
  currency: CurrencyCode;
  simplify?: boolean;
  startsOn?: IsoDate;
  endsOn?: IsoDate;
  /** Friends already on this phone to add. */
  friendIds?: string[];
  /** New people by name. Each also becomes a friend. */
  names?: string[];
}

function addPeople(s: SplitState, ctx: Ctx, g: GroupData, friendIds: readonly string[], names: readonly string[]): MemberId[] {
  const by = g.me;
  const out: MemberId[] = [];
  const have = new Set(Object.keys(g.members).map((m) => s.links[linkKey(g.group.id, m)]));
  for (const fid of friendIds) {
    const f = s.friends[fid];
    if (!f) throw new SplitError('This friend is not on this phone.');
    if (have.has(fid)) continue;
    const m = newMember(ctx, g.group.id, f.name, by, f.userId);
    g.members[m.id] = m;
    touch(g, 'split_member', m.id);
    s.links[linkKey(g.group.id, m.id)] = fid;
    have.add(fid);
    out.push(m.id);
  }
  for (const name of names) {
    if (!clean(name)) continue;
    const fid = ctx.newId('fr');
    s.friends[fid] = { id: fid, name: clean(name), createdAt: ctx.local };
    const m = newMember(ctx, g.group.id, name, by);
    g.members[m.id] = m;
    touch(g, 'split_member', m.id);
    s.links[linkKey(g.group.id, m.id)] = fid;
    out.push(m.id);
  }
  return out;
}

/** Makes a group with you in it, plus the friends and names given. */
export function createGroup(s0: SplitState, ctx: Ctx, input: GroupInput): { state: SplitState; groupId: string } {
  const name = clean(input.name);
  if (!name) throw new SplitError('Give the group a name.');
  if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) throw new SplitError('The trip ends before it starts.');
  const s = clone(s0);
  const id = ctx.newId('grp');
  const group: SplitGroup = {
    id,
    name,
    kind: 'group',
    currency: input.currency,
    simplify: input.simplify ?? true,
    createdAt: ctx.local,
    updatedAt: ctx.now,
    ...(input.type ? { type: input.type } : {}),
    ...(input.emoji ? { emoji: input.emoji } : {}),
    ...(input.startsOn ? { startsOn: input.startsOn } : {}),
    ...(input.endsOn ? { endsOn: input.endsOn } : {}),
  };
  const me = newMember(ctx, id, ctx.myName || 'Me', undefined, ctx.userId);
  const g: GroupData = { group: { ...group, updatedBy: me.id }, members: { [me.id]: { ...me, updatedBy: me.id } }, expenses: {}, payments: {}, tombs: {}, dirty: {}, me: me.id };
  touch(g, 'split_group', id);
  touch(g, 'split_member', me.id);
  s.groups[id] = g;
  addPeople(s, ctx, g, input.friendIds ?? [], input.names ?? []);
  return { state: s, groupId: id };
}

/** Fields to change. Undefined clears a field. */
export type GroupPatch = { [K in 'name' | 'type' | 'emoji' | 'currency' | 'simplify' | 'startsOn' | 'endsOn' | 'archived']?: SplitGroup[K] | undefined };

/** Changes the group's name, dates, currency or settings. A field set to undefined is cleared. */
export function updateGroup(s0: SplitState, ctx: Ctx, groupId: string, patch: GroupPatch): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  const next: Record<string, unknown> = { ...g.group };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === '') delete next[k];
    else next[k] = k === 'name' ? clean(String(v)) : v;
  }
  if (!next.name) throw new SplitError('Give the group a name.');
  const out = next as unknown as SplitGroup;
  if (out.startsOn && out.endsOn && out.endsOn < out.startsOn) throw new SplitError('The trip ends before it starts.');
  g.group = { ...out, updatedAt: ctx.now, ...(g.me ? { updatedBy: g.me } : {}) };
  touch(g, 'split_group', groupId);
  return s;
}

/** Adds people to a group: friends on this phone, or new names. Returns the new member ids. */
export function addMembers(s0: SplitState, ctx: Ctx, groupId: string, people: { friendIds?: string[]; names?: string[] }): { state: SplitState; memberIds: MemberId[] } {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  if (g.group.kind === 'direct') throw new SplitError('Make a group to add more people.');
  const memberIds = addPeople(s, ctx, g, people.friendIds ?? [], people.names ?? []);
  return { state: s, memberIds };
}

/** Net balance of one member in a group, by currency. */
export function memberNet(g: GroupData, memberId: MemberId): Partial<Record<CurrencyCode, number>> {
  const nets = netBalances(Object.values(g.expenses), Object.values(g.payments));
  const out: Partial<Record<CurrencyCode, number>> = {};
  for (const [c, m] of Object.entries(nets) as [CurrencyCode, ShareMap][]) if (m[memberId]) out[c] = m[memberId];
  return out;
}

/** Takes someone out of a group. Only when they owe nothing and are owed nothing. Old bills keep their name. */
export function removeMember(s0: SplitState, ctx: Ctx, groupId: string, memberId: MemberId): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  const m = g.members[memberId];
  if (!m) throw new SplitError('This person is not in the group.');
  if (Object.keys(memberNet(g, memberId)).length) throw new SplitError(`Settle up with ${m.name} first.`);
  g.members[memberId] = { ...m, removed: true, updatedAt: ctx.now, ...(g.me ? { updatedBy: g.me } : {}) };
  touch(g, 'split_member', memberId);
  return s;
}

/**
 * After joining: says which member is you. Pass a member added by name to claim it with its history,
 * or null to join as a new person with `name`.
 */
export function claimMember(s0: SplitState, ctx: Ctx, groupId: string, memberId: MemberId | null, name?: string): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  if (memberId === null) {
    const m = newMember(ctx, groupId, name || ctx.myName || 'Me', undefined, ctx.userId);
    g.members[m.id] = { ...m, updatedBy: m.id };
    touch(g, 'split_member', m.id);
    g.me = m.id;
  } else {
    const m = g.members[memberId];
    if (!m || m.removed) throw new SplitError('This name is not in the group.');
    if (m.userId && m.userId !== ctx.userId) throw new SplitError('Someone else already took this name.');
    g.members[memberId] = { ...m, ...(ctx.userId ? { userId: ctx.userId } : {}), ...(name && clean(name) ? { name: clean(name) } : {}), updatedAt: ctx.now, updatedBy: memberId };
    touch(g, 'split_member', memberId);
    g.me = memberId;
    // A friend this phone made for that name was you all along.
    delete s.links[linkKey(groupId, memberId)];
  }
  return reconcileFriends(s, ctx);
}

/** Puts your user id on your member in every group, after you sign in. */
export function stampUserId(s0: SplitState, ctx: Ctx): SplitState {
  if (!ctx.userId) return s0;
  let s: SplitState | null = null;
  for (const id of Object.keys(s0.groups)) {
    const g0 = s0.groups[id]!;
    if (!g0.me || g0.members[g0.me]?.userId) continue;
    s ??= clone(s0);
    const g = s.groups[id]!;
    g.members[g.me!] = { ...g.members[g.me!]!, userId: ctx.userId, updatedAt: ctx.now, updatedBy: g.me! };
    touch(g, 'split_member', g.me!);
  }
  return s ?? s0;
}

/**
 * Keeps friends and group members linked. Each member who is not you gets a friend.
 * A member with a user id joins the friend with the same id, so one person is one friend across groups.
 */
export function reconcileFriends(s0: SplitState, ctx: Pick<Ctx, 'newId' | 'local'>): SplitState {
  const s = clone(s0);
  let changed = false;
  const merged = new Set<string>();
  const byUser = new Map<string, string>();
  for (const f of Object.values(s.friends)) if (f.userId && !byUser.has(f.userId)) byUser.set(f.userId, f.id);
  for (const g of Object.values(s.groups)) {
    if (!g.me) continue;
    const myUser = g.members[g.me]?.userId;
    for (const m of Object.values(g.members)) {
      if (m.id === g.me || (myUser && m.userId === myUser)) continue;
      const key = linkKey(g.group.id, m.id);
      const fid = s.links[key];
      const f = fid ? s.friends[fid] : undefined;
      if (f) {
        if (m.userId && !f.userId) {
          const other = byUser.get(m.userId);
          if (other && other !== f.id) {
            // The same person, known twice: keep the one that already has the id.
            s.links[key] = other;
            merged.add(f.id);
          } else {
            f.userId = m.userId;
            byUser.set(m.userId, f.id);
          }
          changed = true;
        }
        continue;
      }
      const known = m.userId ? byUser.get(m.userId) : undefined;
      if (known) s.links[key] = known;
      else {
        const id = ctx.newId('fr');
        s.friends[id] = { id, name: m.name, ...(m.userId ? { userId: m.userId } : {}), createdAt: ctx.local };
        if (m.userId) byUser.set(m.userId, id);
        s.links[key] = id;
      }
      changed = true;
    }
  }
  // A friend merged into another one above, with no member left, goes away.
  const linked = new Set(Object.values(s.links));
  for (const id of merged) if (!linked.has(id)) delete s.friends[id];
  return changed ? s : s0;
}

/** The member who is this friend in a group, if any. */
export function memberForFriend(s: SplitState, groupId: string, friendId: string): MemberId | undefined {
  const g = s.groups[groupId];
  if (!g) return undefined;
  return Object.keys(g.members).find((m) => s.links[linkKey(groupId, m)] === friendId && !g.members[m]!.removed);
}

/** The hidden two-person group for bills with one friend. Made when first needed. */
export function directGroup(s0: SplitState, ctx: Ctx, friendId: string, currency: CurrencyCode): { state: SplitState; groupId: string } {
  const found = Object.values(s0.groups).find((g) => g.group.kind === 'direct' && memberForFriend(s0, g.group.id, friendId));
  if (found) return { state: s0, groupId: found.group.id };
  const f = s0.friends[friendId];
  if (!f) throw new SplitError('This friend is not on this phone.');
  const made = createGroup(s0, ctx, { name: f.name, currency, friendIds: [friendId] });
  const g = made.state.groups[made.groupId]!;
  g.group.kind = 'direct';
  return made;
}

export interface ExpenseInput {
  /** The group. Leave out and set `friendId` for a bill with one friend. */
  groupId?: string;
  friendId?: string;
  title: string;
  currency: CurrencyCode;
  totalMinor: number;
  /** Who paid. `'me'` means you paid it all. Keys may be member ids, ME or FRIEND. */
  paid: ShareMap | 'me';
  /** Member ids, ME or FRIEND. */
  split: SplitSpec;
  merchant?: string;
  categoryId?: string;
  at: IsoDateTime;
  note?: string;
  /** A ledger entry on this phone this bill came from. */
  entryId?: string;
  source?: ExpenseSource;
}

function mapKeys<T>(m: Record<string, T>, f: (id: string) => string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(m)) {
    const id = f(k);
    if (id in out) throw new SplitError('The same person is listed twice.');
    out[id] = v;
  }
  return out;
}

function mapSpec(spec: SplitSpec, f: (id: string) => string): SplitSpec {
  switch (spec.type) {
    case 'equal':
      return { type: 'equal', members: spec.members.map(f) };
    case 'exact':
      return { type: 'exact', amounts: mapKeys(spec.amounts, f) };
    case 'percent':
      return { type: 'percent', percents: mapKeys(spec.percents, f) };
    case 'shares':
      return { type: 'shares', shares: mapKeys(spec.shares, f) };
    case 'adjust':
      return { type: 'adjust', members: spec.members.map(f), adjustments: mapKeys(spec.adjustments, f) };
    case 'items':
      return { ...spec, everyone: spec.everyone.map(f), items: spec.items.map((i) => ({ ...i, members: i.members === 'everyone' ? 'everyone' : i.members.map(f) })) };
  }
}

/** Checks a bill and works out the shares. Returns the parts to store. */
function buildExpense(s: SplitState, g: GroupData, input: ExpenseInput, friendMember?: MemberId): Pick<SplitExpense, 'paid' | 'split' | 'shares'> {
  const me = mine(g);
  const resolve = (id: string): MemberId => {
    const out = id === ME ? me : id === FRIEND ? friendMember : id;
    if (!out || !g.members[out]) throw new SplitError('Someone in this bill is not in the group.');
    return out;
  };
  if (!input.title.trim() && !input.merchant?.trim()) throw new SplitError('Add a title.');
  const split = mapSpec(input.split, resolve);
  const paid = input.paid === 'me' ? { [me]: input.totalMinor } : mapKeys(input.paid, resolve);
  const r = splitShares(input.totalMinor, split);
  if (!r.ok) throw new SplitError(r.error);
  const pe = paidError(input.totalMinor, paid);
  if (pe) throw new SplitError(pe);
  // Zero rows say nothing: drop them so the bill reads clean.
  const shares = Object.fromEntries(Object.entries(r.shares).filter(([, v]) => v !== 0));
  return { paid: Object.fromEntries(Object.entries(paid).filter(([, v]) => v !== 0)), split, shares };
}

function target(s: SplitState, ctx: Ctx, input: { groupId?: string; friendId?: string; currency: CurrencyCode }): { state: SplitState; groupId: string; friendMember?: MemberId } {
  if (input.groupId) {
    const fm = input.friendId ? memberForFriend(s, input.groupId, input.friendId) : undefined;
    return { state: clone(s), groupId: input.groupId, ...(fm ? { friendMember: fm } : {}) };
  }
  if (!input.friendId) throw new SplitError('Pick a group or a friend.');
  const d = directGroup(s, ctx, input.friendId, input.currency);
  const state = d.state === s ? clone(s) : d.state;
  const fm = memberForFriend(state, d.groupId, input.friendId);
  return { state, groupId: d.groupId, ...(fm ? { friendMember: fm } : {}) };
}

/** Adds a bill. Throws SplitError with a plain reason when something does not add up. */
export function addExpense(s0: SplitState, ctx: Ctx, input: ExpenseInput): { state: SplitState; groupId: string; expenseId: string } {
  const t = target(s0, ctx, input);
  const s = t.state;
  const g = groupOf(s, t.groupId);
  const parts = buildExpense(s, g, input, t.friendMember);
  const id = ctx.newId('exp');
  const me = g.me!;
  const e: SplitExpense = {
    id,
    groupId: t.groupId,
    title: clean(input.title) || clean(input.merchant ?? ''),
    currency: input.currency,
    totalMinor: input.totalMinor,
    ...parts,
    at: input.at,
    createdBy: me,
    updatedAt: ctx.now,
    updatedBy: me,
    ...(input.merchant?.trim() ? { merchant: input.merchant.trim() } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    ...(input.entryId ? { entryId: input.entryId, entryOwner: me } : {}),
    ...(input.source ? { source: input.source } : {}),
  };
  g.expenses[id] = e;
  touch(g, 'split_expense', id);
  return { state: s, groupId: t.groupId, expenseId: id };
}

/** Changes a bill. Pass the full new values. The group stays the same. */
export function editExpense(s0: SplitState, ctx: Ctx, groupId: string, expenseId: string, input: Omit<ExpenseInput, 'groupId' | 'friendId'>): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  const old = g.expenses[expenseId];
  if (!old) throw new SplitError('This bill is gone.');
  const fm = g.group.kind === 'direct' ? Object.keys(g.members).find((m) => m !== g.me) : undefined;
  const parts = buildExpense(s, g, input, fm);
  const next: SplitExpense = {
    id: old.id,
    groupId,
    title: clean(input.title) || clean(input.merchant ?? ''),
    currency: input.currency,
    totalMinor: input.totalMinor,
    ...parts,
    at: input.at,
    createdBy: old.createdBy,
    updatedAt: ctx.now,
    updatedBy: g.me!,
    ...(input.merchant?.trim() ? { merchant: input.merchant.trim() } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    ...(input.entryId ? { entryId: input.entryId, entryOwner: g.me! } : old.entryId && old.entryOwner ? { entryId: old.entryId, entryOwner: old.entryOwner } : {}),
    ...((input.source ?? old.source) ? { source: (input.source ?? old.source)! } : {}),
  };
  g.expenses[expenseId] = next;
  touch(g, 'split_expense', expenseId);
  return s;
}

/** Deletes a bill for everyone in the group. */
export function deleteExpense(s0: SplitState, ctx: Ctx, groupId: string, expenseId: string): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  if (!g.expenses[expenseId]) return s0;
  delete g.expenses[expenseId];
  tomb(g, 'split_expense', expenseId, ctx.now);
  return s;
}

/** Links a bill to a card spend in your ledger, so reports can count only your share. */
export function linkEntry(s0: SplitState, ctx: Ctx, groupId: string, expenseId: string, entryId: string | null): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  const e = g.expenses[expenseId];
  if (!e) throw new SplitError('This bill is gone.');
  const { entryId: _a, entryOwner: _b, ...rest } = e;
  g.expenses[expenseId] = { ...rest, ...(entryId ? { entryId, entryOwner: mine(g) } : {}), updatedAt: ctx.now, updatedBy: mine(g) };
  touch(g, 'split_expense', expenseId);
  return s;
}

export interface PaymentInput {
  groupId?: string;
  friendId?: string;
  /** Member id, ME or FRIEND. */
  from: string;
  to: string;
  currency: CurrencyCode;
  amountMinor: number;
  at: IsoDateTime;
  note?: string;
  entryId?: string;
}

/** Records money paid to settle up. */
export function settleUp(s0: SplitState, ctx: Ctx, input: PaymentInput): { state: SplitState; groupId: string; paymentId: string } {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new SplitError('Enter an amount above zero.');
  const t = target(s0, ctx, input);
  const s = t.state;
  const g = groupOf(s, t.groupId);
  const me = mine(g);
  const resolve = (id: string): MemberId => {
    const out = id === ME ? me : id === FRIEND ? t.friendMember : id;
    if (!out || !g.members[out]) throw new SplitError('This person is not in the group.');
    return out;
  };
  const from = resolve(input.from);
  const to = resolve(input.to);
  if (from === to) throw new SplitError('Pick two different people.');
  const id = ctx.newId('pay');
  const p: SplitPayment = {
    id,
    groupId: t.groupId,
    currency: input.currency,
    from,
    to,
    amountMinor: input.amountMinor,
    at: input.at,
    createdBy: me,
    updatedAt: ctx.now,
    updatedBy: me,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    ...(input.entryId ? { entryId: input.entryId, entryOwner: me } : {}),
  };
  g.payments[id] = p;
  touch(g, 'split_payment', id);
  return { state: s, groupId: t.groupId, paymentId: id };
}

/**
 * Settles everything with one friend in one currency: one payment in each group where you two have a balance.
 * Returns the new payment ids. Nothing to settle gives an empty list.
 */
export function settleFriend(s0: SplitState, ctx: Ctx, friendId: string, currency: CurrencyCode, note?: string): { state: SplitState; paymentIds: string[] } {
  let s = s0;
  const paymentIds: string[] = [];
  for (const g of Object.values(s0.groups)) {
    const fm = memberForFriend(s0, g.group.id, friendId);
    if (!g.me || !fm) continue;
    const plans = settlePlans(Object.values(g.expenses), Object.values(g.payments)).filter((p) => p.currency === currency);
    const transfers = plans.flatMap((p) => (g.group.simplify ? p.simplified : p.detailed));
    const b = balanceBetween(transfers, g.me, fm)[currency] ?? 0;
    if (!b) continue;
    const r = settleUp(s, ctx, { groupId: g.group.id, from: b > 0 ? fm : g.me, to: b > 0 ? g.me : fm, currency, amountMinor: Math.abs(b), at: ctx.local, ...(note ? { note } : {}) });
    s = r.state;
    paymentIds.push(r.paymentId);
  }
  return { state: s, paymentIds };
}

/** Deletes a payment for everyone in the group. */
export function deletePayment(s0: SplitState, ctx: Ctx, groupId: string, paymentId: string): SplitState {
  const s = clone(s0);
  const g = groupOf(s, groupId);
  if (!g.payments[paymentId]) return s0;
  delete g.payments[paymentId];
  tomb(g, 'split_payment', paymentId, ctx.now);
  return s;
}

/** Forgets a group on this phone only. Friends' copies stay. */
export function forgetGroup(s0: SplitState, groupId: string): SplitState {
  if (!s0.groups[groupId]) return s0;
  const s = clone(s0);
  delete s.groups[groupId];
  for (const k of Object.keys(s.links)) if (k.startsWith(`${groupId}:`)) delete s.links[k];
  return s;
}

/** A friend's display record, for screens. */
export const friendName = (s: SplitState, friendId: string): string => s.friends[friendId]?.name ?? 'Friend';
export type { Friend };
