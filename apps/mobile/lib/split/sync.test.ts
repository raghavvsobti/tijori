import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_CATEGORIES } from '@tijori/core';
import { memoryStorage } from '@tijori/capture';
import { readJson, writeJson } from '../persisted';
import { CONFIG_KEY, beginSignIn, finishSignIn } from '../cloud/cloud';
import { FakeCloud } from '../cloud/fake-server';
import { subtlePort } from '../cloud/port-subtle';
import { buildInviteLink, parseInviteLink } from './invite';
import { emptyState, type GroupData, type SplitState } from './model';
import { ME, addExpense, claimMember, createGroup, deleteExpense, editExpense, loadSplit, saveSplit, settleUp, type Ctx } from './store';
import { SPLIT_PENDING_KEY, SPLIT_STATUS_KEY, applyRemote, continueJoin, joinByLink, loadMeta, makeInvite, markPushed, pendingRows, syncSplits, type SplitEnv, type SplitSyncStatus } from './sync';
import { friendViews, groupView } from './views';

const CONFIG = { url: 'https://abc.supabase.co', anonKey: 'anon-key-anon-key-anon-key-anon' };

interface Phone {
  env: SplitEnv;
  ctx: (extra?: Partial<Ctx>) => Ctx;
  state: () => SplitState;
  change: (fn: (s: SplitState, c: Ctx) => SplitState) => void;
  clock: { ms: number };
}

let ids = 0;
function phone(server: FakeCloud, name: string, withConfig = true): Phone {
  const storage = memoryStorage({ accounts: [], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [] });
  const clock = { ms: 1_800_000_000_000 };
  const env: SplitEnv = { settings: storage.settings, http: server.http, port: subtlePort, nowSeconds: () => Math.floor(clock.ms / 1000) };
  if (withConfig) writeJson(storage.settings, CONFIG_KEY, CONFIG);
  const ctx = (extra: Partial<Ctx> = {}): Ctx => {
    clock.ms += 1000;
    const session = readJson<{ userId?: string } | null>(storage.settings, 'cloudSession', null);
    return { now: clock.ms, local: '2026-12-20T10:00', newId: (p) => `${p}_${name}_${++ids}`, myName: name, ...(session?.userId ? { userId: session.userId } : {}), ...extra };
  };
  return {
    env,
    ctx,
    clock,
    state: () => loadSplit(storage.settings),
    change: (fn) => saveSplit(storage.settings, fn(loadSplit(storage.settings), ctx())),
  };
}

async function signIn(server: FakeCloud, p: Phone, email: string) {
  beginSignIn({ settings: p.env.settings, port: p.env.port }, CONFIG);
  await finishSignIn({ settings: p.env.settings, http: p.env.http, nowSeconds: p.env.nowSeconds }, server.signIn(email, email.split('@')[0]));
}

const group = (p: Phone, id: string): GroupData => p.state().groups[id]!;
const named = (g: GroupData, n: string) => Object.values(g.members).find((m) => m.name === n)!.id;

describe('merge rules', () => {
  function base() {
    const c: Ctx = { now: 10, local: '2026-12-20T10:00', newId: (p) => `${p}${++ids}`, myName: 'Sam' };
    const made = createGroup(emptyState(), c, { name: 'Flat', currency: 'AED', names: ['Ali'] });
    const ali = named(made.state.groups[made.groupId]!, 'Ali');
    const e = addExpense(made.state, { ...c, now: 20 }, { groupId: made.groupId, title: 'Pizza', currency: 'AED', totalMinor: 1000, split: { type: 'equal', members: [ME, ali] }, paid: 'me', at: '2026-12-20T10:00' });
    return { ...e, ali, c };
  }
  const row = (s: SplitState, gid: string, id: string, patch: object, updatedAt: number) => ({ kind: 'split_expense' as const, id, json: JSON.stringify({ ...s.groups[gid]!.expenses[id]!, ...patch, updatedAt }), updatedAt });

  it('newest change wins; a newer change here waits to be sent', () => {
    const { state, groupId, expenseId } = base();
    // Older change from a friend loses to this phone's newer unsent change.
    const kept = applyRemote(state, groupId, [row(state, groupId, expenseId, { title: 'Old' }, 5)]);
    expect(kept.state.groups[groupId]!.expenses[expenseId]!.title).toBe('Pizza');
    expect(kept.changed).toBe(0);
    // Newer change from a friend wins and clears the mark.
    const won = applyRemote(state, groupId, [row(state, groupId, expenseId, { title: 'New' }, 99)]);
    expect(won.state.groups[groupId]!.expenses[expenseId]!.title).toBe('New');
    expect(won.state.groups[groupId]!.dirty[`split_expense:${expenseId}`]).toBeUndefined();
    expect(won.changed).toBe(1);
    // A sent row (not marked) always takes the cloud's copy.
    const sent = markPushed(state, groupId, pendingRows(state.groups[groupId]!));
    expect(Object.keys(sent.groups[groupId]!.dirty)).toEqual([]);
    const took = applyRemote(sent, groupId, [row(state, groupId, expenseId, { title: 'Older but from cloud' }, 1)]);
    expect(took.state.groups[groupId]!.expenses[expenseId]!.title).toBe('Older but from cloud');
  });

  it('deletes win when newer, and a newer edit beats an older delete', () => {
    const { state, groupId, expenseId } = base();
    const sent = markPushed(state, groupId, pendingRows(state.groups[groupId]!));
    const gone = applyRemote(sent, groupId, [{ kind: 'split_expense', id: expenseId, json: null, updatedAt: 50 }]);
    expect(gone.state.groups[groupId]!.expenses[expenseId]).toBeUndefined();
    expect(gone.state.groups[groupId]!.tombs[`split_expense:${expenseId}`]).toBe(50);
    expect(gone.changed).toBe(1);
    // edited here after the delete time: the edit stays
    const edited = { ...state, groups: { ...state.groups } };
    edited.groups[groupId] = { ...state.groups[groupId]!, expenses: { [expenseId]: { ...state.groups[groupId]!.expenses[expenseId]!, updatedAt: 60 } } };
    expect(applyRemote(edited, groupId, [{ kind: 'split_expense', id: expenseId, json: null, updatedAt: 50 }]).state.groups[groupId]!.expenses[expenseId]).toBeDefined();
    // a group is never deleted; damaged rows and unknown groups are skipped
    expect(applyRemote(sent, groupId, [{ kind: 'split_group', id: groupId, json: null, updatedAt: 99 }]).state.groups[groupId]!.group.name).toBe('Flat');
    expect(applyRemote(sent, groupId, [{ kind: 'split_expense', id: 'x', json: '{bad', updatedAt: 99 }]).changed).toBe(0);
    expect(applyRemote(sent, groupId, [{ kind: 'split_expense', id: 'x', json: JSON.stringify({ id: 'x', groupId: 'other', updatedAt: 1 }), updatedAt: 99 }]).changed).toBe(0);
    expect(applyRemote(sent, 'nope', [{ kind: 'split_expense', id: 'x', json: null, updatedAt: 1 }]).changed).toBe(0);
  });

  it('a change made while sending stays marked', () => {
    const { state, groupId, expenseId, c } = base();
    const pending = pendingRows(state.groups[groupId]!);
    expect(pending.map((r) => r.kind)).toEqual(['split_group', 'split_member', 'split_member', 'split_expense']);
    const later = editExpense(state, { ...c, now: 500 }, groupId, expenseId, { title: 'Pizza 2', currency: 'AED', totalMinor: 1000, split: { type: 'equal', members: [ME] }, paid: 'me', at: '2026-12-20T10:00' });
    const out = markPushed(later, groupId, pending);
    expect(Object.keys(out.groups[groupId]!.dirty)).toEqual([`split_expense:${expenseId}`]);
    // delete markers go out as rows too
    const del = deleteExpense(out, { ...c, now: 600 }, groupId, expenseId);
    expect(pendingRows(del.groups[groupId]!).find((r) => r.id === expenseId)).toMatchObject({ deleted: true, updatedAt: 600 });
  });
});

describe('live sync between friends, against a stand-in cloud', () => {
  it('make a group offline, sign in, invite a name-only friend, they join, claim and both stay in step', async () => {
    const server = new FakeCloud();
    const sam = phone(server, 'Sam');
    // Not signed in: everything works on this phone, nothing is sent.
    let gid = '';
    sam.change((s, c) => {
      const made = createGroup(s, c, { name: 'Flat 4B', currency: 'AED', names: ['Ali', 'Sara'] });
      gid = made.groupId;
      return made.state;
    });
    const g0 = group(sam, gid);
    sam.change(
      (s, c) => addExpense(s, c, { groupId: gid, title: 'Rent deposit', currency: 'AED', totalMinor: 300000, split: { type: 'equal', members: [ME, named(g0, 'Ali'), named(g0, 'Sara')] }, paid: 'me', at: '2026-12-20T10:00' }).state,
    );
    expect(await syncSplits(sam.env)).toBeNull();
    expect(groupView(sam.state(), gid)!.pending).toBe(5);
    await expect(makeInvite(sam.env, gid)).rejects.toThrow('Sign in to the cloud to invite friends.');

    await signIn(server, sam, 'sam@gmail.com');
    const first = (await syncSplits(sam.env))!;
    expect(first).toMatchObject({ ok: true, sent: 5 });
    expect(groupView(sam.state(), gid)!.pending).toBe(0);
    expect(loadMeta(sam.env.settings)[gid]).toMatchObject({ onServer: true, url: CONFIG.url });
    // My member now carries my user id.
    expect(group(sam, gid).members[group(sam, gid).me!]!.userId).toBe('user-sam@gmail.com');

    // The server holds only sealed rows: no names, no amounts, no key.
    const stored = JSON.stringify([...server.splitRows.values()]);
    for (const leak of ['Flat', 'Ali', 'Rent', '300000', loadMeta(sam.env.settings)[gid]!.keyHex]) expect(stored).not.toContain(leak);

    // Invite made for Ali's name.
    const friendAli = Object.values(sam.state().friends).find((f) => f.name === 'Ali')!;
    const link = await makeInvite(sam.env, gid, { friendId: friendAli.id });
    expect(link.message).toContain('Hi Ali! Join "Flat 4B"');
    expect(parseInviteLink(link.app)!.memberId).toBe(named(group(sam, gid), 'Ali'));

    // Ali's phone has no cloud set up: the link brings the project. Sign in first, then the join goes on.
    const ali = phone(server, 'Ali K', false);
    const waiting = await joinByLink(ali.env, link.message);
    expect(waiting.status).toBe('needs-sign-in');
    expect(readJson(ali.env.settings, CONFIG_KEY, null)).toEqual(CONFIG);
    await signIn(server, ali, 'ali@gmail.com');
    const joined = (await continueJoin(ali.env))!;
    expect(joined).toMatchObject({ status: 'joined', groupId: gid, suggested: named(group(sam, gid), 'Ali') });
    if (joined.status !== 'joined') throw new Error('not joined');
    expect(joined.claimable.map((m) => m.name).sort()).toEqual(['Ali', 'Sara']);
    expect(readJson(ali.env.settings, SPLIT_PENDING_KEY, null)).toBeNull();
    expect(await continueJoin(ali.env)).toBeNull();
    expect(groupView(ali.state(), gid)).toMatchObject({ name: 'Flat 4B', needsClaim: true, billCount: 1 });

    // Ali claims the name Sam made, and with it the history.
    ali.change((s, c) => claimMember(s, c, gid, joined.suggested!));
    expect(groupView(ali.state(), gid)!.myNet).toEqual([{ minor: -100000, currency: 'AED' }]);
    // Ali adds a bill and pays Sam back part.
    const ag = group(ali, gid);
    ali.change((s, c) => addExpense(s, c, { groupId: gid, title: 'Groceries', currency: 'AED', totalMinor: 9000, split: { type: 'equal', members: [ME, named(ag, 'Sam')] }, paid: 'me', at: '2026-12-20T18:00' }).state);
    ali.change((s, c) => settleUp(s, c, { groupId: gid, from: ME, to: named(ag, 'Sam'), currency: 'AED', amountMinor: 50000, at: '2026-12-20T19:00' }).state);
    expect((await syncSplits(ali.env))!.ok).toBe(true);

    const back = (await syncSplits(sam.env))!;
    expect(back.received).toBe(3);
    const samAli = friendViews(sam.state()).find((f) => f.name === 'Ali')!;
    expect(samAli.joined).toBe(true);
    expect(samAli.balances).toEqual([{ minor: 100000 - 4500 - 50000, currency: 'AED' }]);
    // Sam's view of Ali matches Ali's view of Sam.
    const aliSam = friendViews(ali.state()).find((f) => f.name === 'Sam')!;
    expect(aliSam.balances).toEqual([{ minor: -(100000 - 4500 - 50000), currency: 'AED' }]);

    // Both edit the same bill: the later edit wins on both phones.
    const rent = Object.values(group(sam, gid).expenses).find((e) => e.title === 'Rent deposit')!;
    const edit = (p: Phone, title: string) => p.change((s, c) => editExpense(s, c, gid, rent.id, { title, currency: 'AED', totalMinor: rent.totalMinor, split: rent.split, paid: rent.paid, at: rent.at }));
    edit(ali, 'Deposit (Ali)');
    sam.clock.ms = ali.clock.ms + 60_000;
    edit(sam, 'Deposit (Sam, later)');
    await syncSplits(ali.env);
    await syncSplits(sam.env);
    await syncSplits(ali.env);
    expect(group(sam, gid).expenses[rent.id]!.title).toBe('Deposit (Sam, later)');
    expect(group(ali, gid).expenses[rent.id]!.title).toBe('Deposit (Sam, later)');

    // A delete reaches the other phone.
    sam.change((s, c) => deleteExpense(s, c, gid, rent.id));
    await syncSplits(sam.env);
    await syncSplits(ali.env);
    expect(group(ali, gid).expenses[rent.id]).toBeUndefined();

    // Joining again with the same link is fine and keeps the name.
    const again = await joinByLink(ali.env, link.web);
    expect(again).toMatchObject({ status: 'joined', me: joined.suggested });
  });

  it('a group link: a friend not in the group joins as a new person', async () => {
    const server = new FakeCloud();
    const sam = phone(server, 'Sam');
    await signIn(server, sam, 'sam@gmail.com');
    let gid = '';
    sam.change((s, c) => {
      const made = createGroup(s, c, { name: 'Goa', currency: 'INR' });
      gid = made.groupId;
      return made.state;
    });
    const link = await makeInvite(sam.env, gid);
    const neha = phone(server, 'Neha');
    await signIn(server, neha, 'neha@gmail.com');
    const j = await joinByLink(neha.env, link.app);
    if (j.status !== 'joined') throw new Error(j.status);
    expect(j.claimable).toEqual([]);
    expect(j.suggested).toBeUndefined();
    neha.change((s, c) => claimMember(s, c, gid, null));
    await syncSplits(neha.env);
    await syncSplits(sam.env);
    expect(groupView(sam.state(), gid)!.members.map((m) => m.name)).toEqual(['You', 'Neha']);
    expect(friendViews(sam.state())[0]).toMatchObject({ name: 'Neha', joined: true });
  });

  it('works offline and sends later; refuses bad links, other clouds and strangers', async () => {
    const server = new FakeCloud();
    const sam = phone(server, 'Sam');
    await signIn(server, sam, 'sam@gmail.com');
    let gid = '';
    sam.change((s, c) => {
      const made = createGroup(s, c, { name: 'Trip', currency: 'USD', names: ['Raj'] });
      gid = made.groupId;
      return made.state;
    });
    server.offline = true;
    const off = (await syncSplits(sam.env))!;
    expect(off).toMatchObject({ ok: false, error: 'No internet. Changes stay on this phone for now.' });
    expect(readJson<SplitSyncStatus | null>(sam.env.settings, SPLIT_STATUS_KEY, null)!.ok).toBe(false);
    expect(groupView(sam.state(), gid)!.pending).toBe(3);
    server.offline = false;
    expect((await syncSplits(sam.env))!).toMatchObject({ ok: true, sent: 3 });

    expect(await joinByLink(sam.env, 'not a link')).toEqual({ status: 'bad-link' });
    const meta = loadMeta(sam.env.settings)[gid]!;
    const elsewhere = buildInviteLink({ groupId: gid, groupName: 'x', token: 't', keyHex: meta.keyHex, config: { url: 'https://other.supabase.co', anonKey: CONFIG.anonKey } }).app;
    expect((await joinByLink(sam.env, elsewhere)).status).toBe('other-cloud');

    // Someone who is not in the group cannot read or write it, even knowing its id.
    const eve = phone(server, 'Eve');
    await signIn(server, eve, 'eve@gmail.com');
    eve.change((s, c) => {
      const made = createGroup(s, c, { name: 'Fake', currency: 'USD' });
      const st = { ...made.state, groups: { [gid]: { ...made.state.groups[made.groupId]!, group: { ...made.state.groups[made.groupId]!.group, id: gid } } } };
      return st;
    });
    const res = (await syncSplits(eve.env))!;
    expect(res.ok).toBe(false);
    expect(res.groupErrors![gid]).toBe('You are no longer in this group.');
    expect(JSON.stringify([...server.splitRows.values()].filter((r) => r.group_id === gid).length)).toBe('3');
    await expect(joinByLink(eve.env, buildInviteLink({ groupId: gid, groupName: 'x', token: 'forged', keyHex: meta.keyHex, config: CONFIG }).app)).rejects.toThrow('This link has expired. Ask for a new one.');
  });

  it('a wrong key cannot read the group', async () => {
    const server = new FakeCloud();
    const sam = phone(server, 'Sam');
    await signIn(server, sam, 'sam@gmail.com');
    let gid = '';
    sam.change((s, c) => {
      const made = createGroup(s, c, { name: 'Flat', currency: 'AED' });
      gid = made.groupId;
      return made.state;
    });
    const link = parseInviteLink((await makeInvite(sam.env, gid)).app)!;
    const ali = phone(server, 'Ali');
    await signIn(server, ali, 'ali@gmail.com');
    const bad = buildInviteLink({ ...link, keyHex: 'cd'.repeat(32) }).app;
    await expect(joinByLink(ali.env, bad)).rejects.toThrow('This phone cannot read this group. Join it again with a new link.');
    const st = readJson<SplitSyncStatus | null>(ali.env.settings, SPLIT_STATUS_KEY, null)!;
    expect(st.groupErrors![gid]).toBe('This phone cannot read this group. Join it again with a new link.');
  });
});

describe('schema', () => {
  const sql = readFileSync(new URL('../../../../supabase/schema.sql', import.meta.url).pathname, 'utf8');
  const split = sql.slice(sql.indexOf('-- SplitMoney'));

  it('adds the split tables, functions and rules', () => {
    for (const t of ['split_groups', 'split_members', 'split_invites', 'split_records']) {
      expect(split).toContain(`create table if not exists public.${t} (`);
      expect(split).toContain(`alter table public.${t} enable row level security;`);
    }
    expect(split).toContain("kind in ('split_group', 'split_member', 'split_expense', 'split_payment')");
    for (const f of ['create_split_group(p_id text)', 'create_split_invite(p_group text)', 'join_split_group(p_token text)', 'tj_split_member(g text)']) expect(split).toContain(`create or replace function public.${f}`);
    expect(split).toContain('using (public.tj_split_member(group_id))');
    expect(split).not.toMatch(/grant[^;]*on public\.split_invites/);
    expect(split).not.toMatch(/to anon/);
  });

  it('stays safe to run again, and leaves family rows alone', () => {
    expect(sql).not.toMatch(/\bdrop table\b/i);
    expect(sql.match(/create table (?!if not exists)/g)).toBeNull();
    expect(sql.match(/create index (?!if not exists)/g)).toBeNull();
    expect(sql.match(/create sequence (?!if not exists)/g)).toBeNull();
    expect(sql.match(/create function/g)).toBeNull();
    for (const m of sql.matchAll(/create policy (\w+) on ([\w.]+)/g)) expect(sql).toContain(`drop policy if exists ${m[1]} on ${m[2]};`);
    for (const m of sql.matchAll(/create trigger (\w+) [\s\S]*? on ([\w.]+)/g)) expect(sql).toContain(`drop trigger if exists ${m[1]} on ${m[2]};`);
    expect(sql).toContain("kind text not null check (kind in ('entry', 'account', 'category', 'rule', 'setting'))");
  });
});

describe('your groups on all your devices', () => {
  const link = (p: Phone, keyHex = 'ab'.repeat(32)) => writeJson(p.env.settings, 'cloudVault', { id: 'v1', name: 'Home', role: 'owner', keyHex });
  async function two() {
    const server = new FakeCloud();
    const a = phone(server, 'Sam');
    const b = phone(server, 'SamWeb');
    await signIn(server, a, 'sam@x.com');
    await signIn(server, b, 'sam@x.com');
    link(a);
    link(b);
    let id = '';
    a.change((s, c) => {
      const r = createGroup(s, c, { name: 'Flat', currency: 'AED', names: ['Ali'] });
      id = r.groupId;
      return r.state;
    });
    const sync = async (...ps: Phone[]) => {
      for (const p of ps) expect((await syncSplits(p.env))?.ok).toBe(true);
    };
    // the first round puts the group in the cloud, the next one shares its key
    await sync(a, a);
    return { server, a, b, id, sync };
  }

  it('a group made on the phone shows on the web, as you, and the server never sees its key', async () => {
    const { server, a, b, id, sync } = await two();
    await sync(b);
    expect(group(b, id).group.name).toBe('Flat');
    expect(group(b, id).me).toBe(group(a, id).me);
    expect(JSON.stringify([...server.users.values()])).not.toContain(loadMeta(a.env.settings)[id]!.keyHex);
  });

  it('leaving on one device does not bring the group back, and does not remove it from the other', async () => {
    const { a, b, id, sync } = await two();
    await sync(b);
    b.change((s) => {
      const groups = { ...s.groups };
      delete groups[id];
      return { ...s, groups };
    });
    await sync(b, b, a, a, b);
    expect(b.state().groups[id]).toBeUndefined();
    expect(group(a, id).group.name).toBe('Flat');
  });

  it('a family member gets nothing, and neither does a device that is not in the family', async () => {
    const { server, id } = await two();
    const wife = phone(server, 'Asha');
    await signIn(server, wife, 'asha@x.com');
    link(wife);
    const loose = phone(server, 'SamNew');
    await signIn(server, loose, 'sam@x.com');
    for (const p of [wife, loose]) {
      await syncSplits(p.env);
      expect(p.state().groups[id]).toBeUndefined();
    }
  });
});
