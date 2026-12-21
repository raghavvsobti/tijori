import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { draftFromEntry } from './auto';
import { autoSplitFor, habitFor, splitHistory } from './memory';
import { emptyState, linkKey, type SplitState } from './model';
import {
  FRIEND,
  ME,
  SplitError,
  addExpense,
  addFriend,
  addMembers,
  claimMember,
  createGroup,
  deleteExpense,
  deletePayment,
  directGroup,
  editExpense,
  forgetGroup,
  linkEntry,
  memberForFriend,
  reconcileFriends,
  removeMember,
  renameFriend,
  settleFriend,
  settleUp,
  stampUserId,
  updateGroup,
  type Ctx,
} from './store';
import { activity, entrySplit, friendViews, groupView, groupViews, realSpend, totals, yourEffectText } from './views';

function ctx(extra: Partial<Ctx> = {}): Ctx {
  let n = 0;
  let t = 1_000;
  return {
    get now() {
      return (t += 1000);
    },
    local: '2026-12-20T10:00',
    newId: (p) => `${p}${++n}`,
    myName: 'Sam',
    ...extra,
  } as Ctx;
}

/** A flat with Sam (you), Ali and Sara, all added by name. */
function flat(c = ctx()) {
  const made = createGroup(emptyState(), c, { name: 'Flat 4B', type: 'home', currency: 'AED', names: ['Ali', 'Sara'] });
  const g = made.state.groups[made.groupId]!;
  const byName = (n: string) => Object.values(g.members).find((m) => m.name === n)!.id;
  return { s: made.state, gid: made.groupId, me: g.me!, ali: byName('Ali'), sara: byName('Sara'), c };
}

describe('groups and friends', () => {
  it('makes a group with you and new friends, marked as on this phone', () => {
    const { s, gid, me } = flat();
    const g = s.groups[gid]!;
    expect(Object.values(g.members).map((m) => m.name)).toEqual(['Sam', 'Ali', 'Sara']);
    expect(g.me).toBe(me);
    expect(Object.keys(g.dirty)).toHaveLength(4);
    expect(Object.values(s.friends).map((f) => f.name)).toEqual(['Ali', 'Sara']);
    const v = groupView(s, gid)!;
    expect(v).toMatchObject({ name: 'Flat 4B', kind: 'group', needsClaim: false, pending: 4, billCount: 0, simplify: true });
    expect(v.members.map((m) => m.name)).toEqual(['You', 'Ali', 'Sara']);
  });

  it('checks names and dates', () => {
    const c = ctx();
    expect(() => createGroup(emptyState(), c, { name: '  ', currency: 'AED' })).toThrow(SplitError);
    expect(() => createGroup(emptyState(), c, { name: 'Trip', currency: 'AED', startsOn: '2026-12-10', endsOn: '2026-12-01' })).toThrow('The trip ends before it starts.');
    expect(() => addFriend(emptyState(), c, ' ')).toThrow('Enter a name.');
  });

  it('adds an existing friend once, renames, updates and archives', () => {
    const c = ctx();
    const f = addFriend(emptyState(), c, 'Raj');
    const g = createGroup(f.state, c, { name: 'Goa', currency: 'INR', friendIds: [f.friendId] });
    const again = addMembers(g.state, c, g.groupId, { friendIds: [f.friendId], names: ['Neha'] });
    expect(again.memberIds).toHaveLength(1);
    expect(memberForFriend(again.state, g.groupId, f.friendId)).toBeDefined();
    const renamed = renameFriend(again.state, f.friendId, 'Raj K');
    expect(groupView(renamed, g.groupId)!.members.map((m) => m.name)).toContain('Raj K');
    const up = updateGroup(renamed, c, g.groupId, { name: 'Goa 2026', startsOn: '2026-12-18', endsOn: '2026-12-24', archived: true });
    expect(up.groups[g.groupId]!.group).toMatchObject({ name: 'Goa 2026', startsOn: '2026-12-18', archived: true });
    const cleared = updateGroup(up, c, g.groupId, { startsOn: undefined, endsOn: undefined, archived: undefined });
    expect(cleared.groups[g.groupId]!.group.startsOn).toBeUndefined();
    expect(() => updateGroup(up, c, g.groupId, { name: '' })).toThrow('Give the group a name.');
    expect(groupViews(up).map((v) => v.archived)).toEqual([true]);
    expect(() => addMembers(up, c, 'nope', {})).toThrow('This group is not on this phone.');
  });
});

describe('bills', () => {
  it('every split type through the store, with you as ME', () => {
    const { s, gid, me, ali, sara, c } = flat();
    const base = { groupId: gid, currency: 'AED' as const, at: '2026-12-20T20:00' };
    let st: SplitState = s;
    const add = (title: string, totalMinor: number, split: Parameters<typeof addExpense>[2]['split'], paid: Parameters<typeof addExpense>[2]['paid'] = 'me') => {
      const r = addExpense(st, c, { ...base, title, totalMinor, split, paid });
      st = r.state;
      return st.groups[gid]!.expenses[r.expenseId]!;
    };
    expect(add('Dinner', 10000, { type: 'equal', members: [ME, ali, sara] }).shares).toEqual({ [me]: 3334, [ali]: 3333, [sara]: 3333 });
    expect(add('Rent', 900000, { type: 'percent', percents: { [ME]: 40, [ali]: 30, [sara]: 30 } }).shares).toEqual({ [me]: 360000, [ali]: 270000, [sara]: 270000 });
    expect(add('Wifi', 30000, { type: 'shares', shares: { [ME]: 1, [ali]: 2 } }).shares).toEqual({ [me]: 10000, [ali]: 20000 });
    expect(add('Taxi', 5000, { type: 'exact', amounts: { [ali]: 5000, [sara]: 0 } }, { [ali]: 5000 }).shares).toEqual({ [ali]: 5000 });
    expect(add('Cake', 6000, { type: 'adjust', members: [ME, ali, sara], adjustments: { [sara]: 600 } }).shares).toEqual({ [me]: 1800, [ali]: 1800, [sara]: 2400 });
    const items = add('Lunch', 4000 + 2000 + 600, {
      type: 'items',
      everyone: [ME, ali, sara],
      items: [
        { name: 'Biryani', amountMinor: 4000, members: [ME, ali] },
        { name: 'Chai', amountMinor: 2000, members: 'everyone' },
      ],
      taxMinor: 600,
    });
    expect(Object.values(items.shares).reduce((a, v) => a + v, 0)).toBe(6600);
    expect(items.split.type).toBe('items');
    // two payers
    const two = add('Groceries', 15000, { type: 'equal', members: [ME, ali, sara] }, { [ME]: 10000, [ali]: 5000 });
    expect(two.paid).toEqual({ [me]: 10000, [ali]: 5000 });
    expect(groupView(st, gid)!.billCount).toBe(7);
  });

  it('refuses bills that do not add up, in plain words', () => {
    const { s, gid, ali, c } = flat();
    const base = { groupId: gid, currency: 'AED' as const, at: '2026-12-20T20:00', title: 'X' };
    expect(() => addExpense(s, c, { ...base, totalMinor: 100, split: { type: 'exact', amounts: { [ali]: 90 } }, paid: 'me' })).toThrow('Amounts add up to 0.90, not 1.00.');
    expect(() => addExpense(s, c, { ...base, totalMinor: 100, split: { type: 'equal', members: [ali] }, paid: { [ali]: 50 } })).toThrow('Paid amounts add up to 0.50, not 1.00.');
    expect(() => addExpense(s, c, { ...base, totalMinor: 100, split: { type: 'equal', members: ['ghost'] }, paid: 'me' })).toThrow('Someone in this bill is not in the group.');
    expect(() => addExpense(s, c, { ...base, title: ' ', totalMinor: 100, split: { type: 'equal', members: [ali] }, paid: 'me' })).toThrow('Add a title.');
    expect(() => addExpense(s, c, { ...base, totalMinor: 100, split: { type: 'shares', shares: { [ali]: 1, [ME]: 1 } }, paid: { [ali]: 50, [ME]: 50 } })).not.toThrow();
    const me = s.groups[gid]!.me!;
    expect(() => addExpense(s, c, { ...base, totalMinor: 100, split: { type: 'exact', amounts: { [ME]: 50, [me]: 50 } }, paid: 'me' })).toThrow('The same person is listed twice.');
    expect(() => addExpense(s, c, { currency: 'AED', at: 'x', title: 'X', totalMinor: 1, split: { type: 'equal', members: [ME] }, paid: 'me' })).toThrow('Pick a group or a friend.');
  });

  it('edits and deletes bills, leaving a delete marker to send', () => {
    const { s, gid, ali, c } = flat();
    const r = addExpense(s, c, { groupId: gid, title: 'Pizza', currency: 'AED', totalMinor: 6000, split: { type: 'equal', members: [ME, ali] }, paid: 'me', at: '2026-12-20T20:00', entryId: 'entry-1' });
    const ed = editExpense(r.state, c, gid, r.expenseId, { title: 'Pizza night', currency: 'AED', totalMinor: 9000, split: { type: 'equal', members: [ME, ali] }, paid: 'me', at: '2026-12-20T20:00' });
    const e = ed.groups[gid]!.expenses[r.expenseId]!;
    expect(e).toMatchObject({ title: 'Pizza night', totalMinor: 9000, entryId: 'entry-1' });
    expect(() => editExpense(r.state, c, gid, 'nope', { title: 'x', currency: 'AED', totalMinor: 1, split: { type: 'equal', members: [ME] }, paid: 'me', at: 'x' })).toThrow('This bill is gone.');
    const del = deleteExpense(ed, c, gid, r.expenseId);
    expect(del.groups[gid]!.expenses[r.expenseId]).toBeUndefined();
    expect(del.groups[gid]!.tombs[`split_expense:${r.expenseId}`]).toBeGreaterThan(0);
    expect(del.groups[gid]!.dirty[`split_expense:${r.expenseId}`]).toBe(true);
    expect(deleteExpense(del, c, gid, r.expenseId)).toBe(del);
  });

  it('a bill with one friend outside groups makes a hidden one-to-one group', () => {
    const c = ctx();
    const f = addFriend(emptyState(), c, 'Ali');
    const r = addExpense(f.state, c, { friendId: f.friendId, title: 'Coffee', currency: 'AED', totalMinor: 3000, split: { type: 'equal', members: [ME, FRIEND] }, paid: 'me', at: '2026-12-20T09:00' });
    expect(r.state.groups[r.groupId]!.group.kind).toBe('direct');
    expect(groupViews(r.state)).toHaveLength(0);
    expect(groupViews(r.state, true)[0]!.name).toBe('Ali');
    // the next bill reuses it
    const r2 = addExpense(r.state, c, { friendId: f.friendId, title: 'Lunch', currency: 'AED', totalMinor: 2000, split: { type: 'equal', members: [ME, FRIEND] }, paid: { [FRIEND]: 2000 }, at: '2026-12-20T13:00' });
    expect(r2.groupId).toBe(r.groupId);
    expect(directGroup(r2.state, c, f.friendId, 'AED').groupId).toBe(r.groupId);
    const [ali] = friendViews(r2.state);
    expect(ali).toMatchObject({ name: 'Ali', balances: [{ minor: 500, currency: 'AED' }], directGroupId: r.groupId, groupIds: [] });
    expect(() => addMembers(r2.state, c, r.groupId, { names: ['X'] })).toThrow('Make a group to add more people.');
  });
});

describe('balances and settling up', () => {
  it('friend balances, totals, settle to zero and per currency', () => {
    const { s, gid, ali, sara, c } = flat();
    let st = addExpense(s, c, { groupId: gid, title: 'Dinner', currency: 'AED', totalMinor: 9000, split: { type: 'equal', members: [ME, ali, sara] }, paid: 'me', at: '2026-12-20T20:00' }).state;
    st = addExpense(st, c, { groupId: gid, title: 'Chai', currency: 'INR', totalMinor: 6000, split: { type: 'equal', members: [ME, ali] }, paid: { [ali]: 6000 }, at: '2026-12-20T21:00' }).state;
    const fs = friendViews(st);
    const fa = fs.find((f) => f.name === 'Ali')!;
    expect(fa.balances).toEqual([
      { minor: 3000, currency: 'AED' },
      { minor: -3000, currency: 'INR' },
    ]);
    expect(totals(fs)).toEqual({
      owedToYou: [{ minor: 6000, currency: 'AED' }],
      youOwe: [{ minor: 3000, currency: 'INR' }],
      net: [
        { minor: 6000, currency: 'AED' },
        { minor: -3000, currency: 'INR' },
      ],
    });
    expect(groupView(st, gid)!.myNet).toEqual([
      { minor: 6000, currency: 'AED' },
      { minor: -3000, currency: 'INR' },
    ]);
    // Ali settles AED in the group, then you settle INR with Ali in one go.
    st = settleUp(st, c, { groupId: gid, from: ali, to: ME, currency: 'AED', amountMinor: 3000, at: '2026-12-21T09:00' }).state;
    const sf = settleFriend(st, c, fa.id, 'INR');
    expect(sf.paymentIds).toHaveLength(1);
    st = sf.state;
    expect(friendViews(st).find((f) => f.name === 'Ali')!.balances).toEqual([]);
    expect(settleFriend(st, c, fa.id, 'INR').paymentIds).toEqual([]);
    expect(() => settleUp(st, c, { groupId: gid, from: ali, to: ali, currency: 'AED', amountMinor: 1, at: 'x' })).toThrow('Pick two different people.');
    expect(() => settleUp(st, c, { groupId: gid, from: ali, to: ME, currency: 'AED', amountMinor: 0, at: 'x' })).toThrow('Enter an amount above zero.');
    expect(() => settleUp(st, c, { groupId: gid, from: 'x', to: ME, currency: 'AED', amountMinor: 1, at: 'x' })).toThrow('This person is not in the group.');
  });

  it('smart settle shows fewer payments; detailed mode keeps pairs', () => {
    const { s, gid, ali, sara, c } = flat();
    // Ali owes you 10, Sara owes Ali 10: simplified, Sara pays you.
    let st = addExpense(s, c, { groupId: gid, title: 'A', currency: 'AED', totalMinor: 2000, split: { type: 'equal', members: [ME, ali] }, paid: 'me', at: '2026-12-20T10:00' }).state;
    st = addExpense(st, c, { groupId: gid, title: 'B', currency: 'AED', totalMinor: 2000, split: { type: 'equal', members: [ali, sara] }, paid: { [ali]: 2000 }, at: '2026-12-20T11:00' }).state;
    const v = groupView(st, gid)!;
    expect(v.plans[0]!.saved).toBe(1);
    expect(v.payments).toHaveLength(1);
    expect(friendViews(st).map((f) => [f.name, f.balances[0]?.minor ?? 0])).toEqual([
      ['Sara', 1000],
      ['Ali', 0],
    ]);
    const detailed = updateGroup(st, c, gid, { simplify: false });
    expect(groupView(detailed, gid)!.payments).toHaveLength(2);
    expect(friendViews(detailed).find((f) => f.name === 'Ali')!.balances).toEqual([{ minor: 1000, currency: 'AED' }]);
  });

  it('removes someone only when settled', () => {
    const { s, gid, ali, sara, c } = flat();
    const st = addExpense(s, c, { groupId: gid, title: 'A', currency: 'AED', totalMinor: 2000, split: { type: 'equal', members: [ME, ali] }, paid: 'me', at: '2026-12-20T10:00' }).state;
    expect(() => removeMember(st, c, gid, ali)).toThrow('Settle up with Ali first.');
    const out = removeMember(st, c, gid, sara);
    expect(out.groups[gid]!.members[sara]!.removed).toBe(true);
    expect(() => removeMember(st, c, gid, 'nope')).toThrow('This person is not in the group.');
  });

  it('payments can be deleted', () => {
    const { s, gid, ali, c } = flat();
    const r = settleUp(s, c, { groupId: gid, from: ali, to: ME, currency: 'AED', amountMinor: 100, at: '2026-12-20T10:00', note: 'cash' });
    expect(activity(r.state)[0]).toMatchObject({ kind: 'payment', title: 'Ali paid you', yourEffect: -100, pending: true });
    const d = deletePayment(r.state, c, gid, r.paymentId);
    expect(d.groups[gid]!.payments).toEqual({});
    expect(deletePayment(d, c, gid, r.paymentId)).toBe(d);
  });
});

describe('joining and claiming a name', () => {
  it('claims a name added by the friend who made the group, with its history', () => {
    const { s, gid, ali, c } = flat();
    // Ali's phone: the same group arrives with no "me" yet.
    const theirs: SplitState = { ...emptyState(), groups: { [gid]: { ...s.groups[gid]!, me: undefined as unknown as string, dirty: {} } } };
    delete theirs.groups[gid]!.me;
    expect(groupView(theirs, gid)!.needsClaim).toBe(true);
    const aliCtx = ctx({ userId: 'user-ali', myName: 'Ali K' });
    const claimed = claimMember(theirs, aliCtx, gid, ali);
    const g = claimed.groups[gid]!;
    expect(g.me).toBe(ali);
    expect(g.members[ali]!.userId).toBe('user-ali');
    expect(g.dirty[`split_member:${ali}`]).toBe(true);
    // Sam and Sara become Ali's friends; Ali is not their own friend.
    expect(
      Object.values(claimed.friends)
        .map((f) => f.name)
        .sort(),
    ).toEqual(['Sam', 'Sara']);
    expect(() => claimMember(claimed, ctx({ userId: 'user-x' }), gid, ali)).toThrow('Someone else already took this name.');
    expect(() => claimMember(theirs, aliCtx, gid, 'nope')).toThrow('This name is not in the group.');
    const fresh = claimMember(theirs, aliCtx, gid, null, 'Zed');
    expect(fresh.groups[gid]!.members[fresh.groups[gid]!.me!]!.name).toBe('Zed');
  });

  it('one person in two groups is one friend once they have joined', () => {
    const c = ctx();
    let st = createGroup(emptyState(), c, { name: 'Flat', currency: 'AED', names: ['Ali'] }).state;
    st = createGroup(st, c, { name: 'Trip', currency: 'AED', names: ['Ali'] }).state;
    expect(Object.values(st.friends)).toHaveLength(2);
    // Ali joined both groups and claimed both names.
    for (const g of Object.values(st.groups)) for (const m of Object.values(g.members)) if (m.name === 'Ali') m.userId = 'user-ali';
    const merged = reconcileFriends(st, c);
    expect(Object.values(merged.friends)).toHaveLength(1);
    expect(friendViews(merged)[0]!.groupIds).toHaveLength(2);
    expect(reconcileFriends(merged, c)).toBe(merged);
  });

  it('puts your user id on your members after sign in', () => {
    const { s, gid, me } = flat();
    expect(stampUserId(s, ctx())).toBe(s);
    const out = stampUserId(s, ctx({ userId: 'user-sam' }));
    expect(out.groups[gid]!.members[me]!.userId).toBe('user-sam');
    expect(stampUserId(out, ctx({ userId: 'user-sam' }))).toBe(out);
  });

  it('forgets a group on this phone', () => {
    const { s, gid } = flat();
    const out = forgetGroup(s, gid);
    expect(out.groups).toEqual({});
    expect(Object.keys(out.links).some((k) => k.startsWith(gid))).toBe(false);
    expect(forgetGroup(out, gid)).toBe(out);
  });
});

describe('ledger link, real spend and suggestions', () => {
  const entry: Entry = { id: 'e1', accountId: 'card', kind: 'expense', money: { minor: -9000, currency: 'AED' }, occurredAt: '2026-12-20T20:00', merchant: 'Starbucks Mall', categoryId: 'dining', source: 'sms' };

  it('a card spend split three ways counts only your share', () => {
    const { s, gid, ali, sara, c } = flat();
    const draft = draftFromEntry(entry, { groupId: gid, memberIds: [ali, sara, ME], splitType: 'equal' });
    expect(draft).toMatchObject({ groupId: gid, title: 'Starbucks Mall', totalMinor: 9000, paid: 'me', entryId: 'e1', source: 'sms' });
    const r = addExpense(s, c, draft);
    expect(realSpend(r.state, entry)).toEqual({ minor: -3000, currency: 'AED' });
    expect(entrySplit(r.state, 'e1')).toEqual({ spent: { minor: -3000, currency: 'AED' }, lent: { minor: 6000, currency: 'AED' }, groupId: gid, expenseId: r.expenseId });
    expect(realSpend(r.state, { ...entry, id: 'other' })).toEqual(entry.money);
    expect(entrySplit(r.state, 'other')).toBeNull();
    const unlinked = linkEntry(r.state, c, gid, r.expenseId, null);
    expect(realSpend(unlinked, entry)).toEqual(entry.money);
    const relinked = linkEntry(unlinked, c, gid, r.expenseId, 'e1');
    expect(realSpend(relinked, entry).minor).toBe(-3000);
    expect(() => linkEntry(r.state, c, gid, 'nope', null)).toThrow('This bill is gone.');
  });

  it('drafts other split types evenly and without a suggestion', () => {
    expect(draftFromEntry(entry).split).toEqual({ type: 'equal', members: [ME] });
    expect(draftFromEntry(entry, { groupId: 'g', memberIds: ['a', 'b'], splitType: 'shares' }).split).toEqual({ type: 'shares', shares: { a: 1, b: 1 } });
    expect(draftFromEntry({ ...entry, merchant: undefined as unknown as string, note: '' }, { groupId: 'g', memberIds: ['a', 'b'], splitType: 'percent' })).toMatchObject({
      title: 'Card spend',
      split: { type: 'percent', percents: { a: 50, b: 50 } },
    });
  });

  it('learns habits and suggests auto splits, with the friend for one-to-one groups', () => {
    const c = ctx();
    const f = addFriend(emptyState(), c, 'Ali');
    let st = f.state;
    for (const at of ['2026-12-01T09:00', '2026-12-08T09:00'])
      st = addExpense(st, c, { friendId: f.friendId, title: 'Starbucks', merchant: 'STARBUCKS 12', categoryId: 'dining', currency: 'AED', totalMinor: 3000, split: { type: 'equal', members: [ME, FRIEND] }, paid: 'me', at }).state;
    expect(splitHistory(st)).toHaveLength(2);
    expect(habitFor(st, { merchant: 'Starbucks' })).toMatchObject({ basis: 'merchant', times: 2, reason: 'You split Starbucks with Ali twice before.' });
    const sug = autoSplitFor(st, entry)!;
    expect(sug).toMatchObject({ basis: 'merchant', splitType: 'equal', friendIds: [f.friendId] });
    expect(autoSplitFor(st, { ...entry, merchant: 'Ikea', categoryId: 'shopping' })).toBeNull();
    const { s, gid, c: c2 } = flat();
    const trip = updateGroup(s, c2, gid, { startsOn: '2026-12-19', endsOn: '2026-12-22' });
    expect(autoSplitFor(trip, { ...entry, merchant: 'Beach' })).toMatchObject({ groupId: gid, basis: 'trip' });
    expect(autoSplitFor(trip, { ...entry, merchant: 'Beach' })!.friendIds).toBeUndefined();
  });

  it('activity reads in plain words', () => {
    const { s, gid, ali, c } = flat();
    const st = addExpense(s, c, { groupId: gid, title: 'Taxi', currency: 'AED', totalMinor: 4000, split: { type: 'equal', members: [ME, ali] }, paid: { [ali]: 4000 }, at: '2026-12-20T10:00' }).state;
    const [item] = activity(st, { groupId: gid });
    expect(item).toMatchObject({ kind: 'expense', title: 'Taxi', yourEffect: -2000, byName: 'You', groupName: 'Flat 4B' });
    expect(yourEffectText(item!, 'AED 20.00')).toBe('You borrowed AED 20.00');
    expect(yourEffectText({ kind: 'expense', yourEffect: 5 }, 'x')).toBe('You lent x');
    expect(yourEffectText({ kind: 'payment', yourEffect: 5 }, 'x')).toBe('You paid x');
    expect(yourEffectText({ kind: 'payment', yourEffect: -5 }, 'x')).toBe('You got x');
    expect(yourEffectText({ kind: 'payment', yourEffect: 0 }, 'x')).toBe('Not you');
    expect(yourEffectText({ kind: 'expense', yourEffect: 0 }, 'x')).toBe('Not involved');
    const fid = st.links[linkKey(gid, ali)]!;
    expect(activity(st, { friendId: fid })).toHaveLength(1);
    expect(activity(st, { friendId: 'nobody' })).toHaveLength(0);
    expect(activity(st, { limit: 0 })).toHaveLength(1);
  });
});
