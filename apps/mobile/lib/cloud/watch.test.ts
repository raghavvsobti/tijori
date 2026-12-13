import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Account, type Entry } from '@tijori/core';
import { memoryStorage } from '@tijori/capture';
import { writeJson } from '../persisted';
import { personTag, scopedStore } from '../people';
import { createInvite } from './api';
import { makePhoneCode } from './auth';
import { CONFIG_KEY, beginSignIn, connect, createAndLink, finishSignIn, linkedVault, syncNow } from './cloud';
import { FakeCloud } from './fake-server';
import { subtlePort } from './port-subtle';
import { WrongPassphrase } from './vault-key';
import { addWatch, removeWatch, syncWatched, watchStatus, watchedList, type WatchEnv } from './watch';

const CONFIG = { url: 'https://abc.supabase.co', anonKey: 'sb_publishable_0123456789abcdef' };
const acct = (id: string, institution: string): Account => ({ id, profileId: 'me', currency: 'INR', kind: 'bank', institution, smsSenders: ['HDFCBK'] });
const entry = (id: string, accountId: string, minor: number, merchant = `Shop ${id}`): Entry => ({ id, accountId, kind: 'expense', money: { minor, currency: 'INR' }, occurredAt: '2026-12-01T10:00', source: 'manual', merchant });

function phone(server: FakeCloud, accounts: Account[], entries: Entry[]) {
  const storage = memoryStorage({ accounts, categories: [...DEFAULT_CATEGORIES], rules: [], entries });
  const alerts: string[] = [];
  const env: WatchEnv = {
    settings: storage.settings,
    store: () => storage.store,
    refresh: () => undefined,
    reset: (s) => void storage.replace(s),
    http: server.http,
    port: subtlePort,
    nowSeconds: () => 1_800_000_000,
    onWatchedEntry: (label, e, a) => void alerts.push(`${label}: ${e.money.minor} ${e.merchant ?? ''} ${a?.institution ?? '?'}`),
  };
  writeJson(storage.settings, CONFIG_KEY, CONFIG);
  return { env, storage, alerts };
}

async function signIn(server: FakeCloud, env: WatchEnv, email: string) {
  beginSignIn(env, CONFIG);
  await finishSignIn(env, server.signIn(email));
}

const ids = (list: { id: string }[]) => list.map((x) => x.id).sort();

describe('following mummy', () => {
  async function setup() {
    const server = new FakeCloud();
    const mom = phone(server, [acct('mom-sbi', 'SBI')], [entry('m1', 'mom-sbi', -500, 'Sabzi')]);
    await signIn(server, mom.env, 'mom@gmail.com');
    await createAndLink(mom.env, 'Mummy', 'mummy ki tijori');
    const { conn } = await connect(mom.env);
    const code = makePhoneCode(CONFIG, await createInvite(conn, linkedVault(mom.env.settings)!.id, 'member'));

    const me = phone(server, [acct('my-hdfc', 'HDFC')], [entry('r1', 'my-hdfc', -9900, 'Gym')]);
    writeJson(me.storage.settings, 'budgets', [{ categoryId: 'food', currency: 'INR', limitMinor: 1 }]);
    await signIn(server, me.env, 'raghav@gmail.com');
    await createAndLink(me.env, 'Raghav', 'meri tijori 123');
    return { server, mom, me, code, vault: linkedVault(mom.env.settings)!.id };
  }

  it('brings her accounts and entries here under her name, without alerts for her history', async () => {
    const { me, code, vault } = await setup();
    await expect(addWatch(me.env, code, 'wrong words', 'Mummy')).rejects.toBeInstanceOf(WrongPassphrase);
    await addWatch(me.env, code, 'mummy ki tijori', 'Mummy');
    expect(watchedList(me.env.settings).map((w) => [w.label, w.role])).toEqual([['Mummy', 'member']]);
    const hers = me.storage.store.accounts().find((a) => a.id === 'mom-sbi')!;
    expect(hers.profileId).toBe(personTag(vault));
    expect(ids(me.storage.store.entries())).toEqual(['m1', 'r1']);
    expect(ids(scopedStore(me.storage.store, 'me').entries())).toEqual(['r1']);
    expect(ids(scopedStore(me.storage.store, personTag(vault)).entries())).toEqual(['m1']);
    expect(me.alerts).toEqual([]);
  });

  it('never sends my data to her, and never sends hers into mine', async () => {
    const { server, mom, me, code, vault } = await setup();
    await addWatch(me.env, code, 'mummy ki tijori', 'Mummy');
    me.storage.store.saveEntry(entry('r2', 'my-hdfc', -100));
    await syncNow(me.env);
    await syncWatched(me.env);
    await syncNow(mom.env);
    expect(ids(mom.storage.store.entries())).toEqual(['m1']);
    expect(mom.storage.store.accounts().map((a) => a.id)).toEqual(['mom-sbi']);
    const myVault = linkedVault(me.env.settings)!.id;
    const mine = [...server.rows.values()].filter((r) => r.vault_id === myVault).map((r) => r.id);
    expect(mine).not.toContain('m1');
    expect(mine).not.toContain('mom-sbi');
    expect(mine).toContain('r2');
    const hersRows = [...server.rows.values()].filter((r) => r.vault_id === vault).map((r) => r.id);
    expect(hersRows).not.toContain('budgets');
    expect(hersRows).not.toContain('r2');
  });

  it('lets me log cash, fix a category, delete and add an account for her, and her phone gets it all', async () => {
    const { mom, me, code, vault } = await setup();
    await addWatch(me.env, code, 'mummy ki tijori', 'Mummy');
    const tag = personTag(vault);
    me.storage.store.saveAccount({ id: 'mom-cash', profileId: tag, currency: 'INR', kind: 'cash', institution: 'Cash wallet', smsSenders: [] });
    me.storage.store.saveEntry({ ...entry('c1', 'mom-cash', -200, 'Doodh') });
    me.storage.store.deleteEntry('m1');
    me.storage.store.saveEntry({ ...entry('m1', 'mom-sbi', -500, 'Sabzi'), categoryId: 'food' });
    await syncWatched(me.env);
    expect(watchStatus(me.env.settings, vault)).toMatchObject({ ok: true, sent: 3 });
    await syncNow(mom.env);
    expect(mom.storage.store.accounts().find((a) => a.id === 'mom-cash')?.profileId).toBe('me');
    expect(mom.storage.store.entries().find((e) => e.id === 'm1')?.categoryId).toBe('food');
    expect(ids(mom.storage.store.entries())).toEqual(['c1', 'm1']);
    me.storage.store.deleteEntry('c1');
    await syncWatched(me.env);
    await syncNow(mom.env);
    expect(ids(mom.storage.store.entries())).toEqual(['m1']);
  });

  it('alerts me for each new entry from her phone', async () => {
    const { mom, me, code } = await setup();
    await addWatch(me.env, code, 'mummy ki tijori', 'Mummy');
    mom.storage.store.saveEntry(entry('m2', 'mom-sbi', -1200, 'Pharmacy'));
    await syncNow(mom.env);
    await syncWatched(me.env);
    expect(me.alerts).toEqual(['Mummy: -1200 Pharmacy SBI']);
    await syncWatched(me.env);
    expect(me.alerts).toHaveLength(1);
  });

  it('a view-only invite keeps my changes here, and removing her takes her data off this phone only', async () => {
    const { server, mom, me, vault } = await setup();
    const { conn } = await connect(mom.env);
    const viewCode = makePhoneCode(CONFIG, await createInvite(conn, vault, 'viewer'));
    await addWatch(me.env, viewCode, 'mummy ki tijori', 'Mummy');
    me.storage.store.saveEntry(entry('x', 'mom-sbi', -1));
    await syncWatched(me.env);
    expect(watchStatus(me.env.settings, vault)).toMatchObject({ ok: true, sent: 0, heldBack: 1 });
    const before = server.rows.size;
    removeWatch(me.env, vault);
    expect(me.storage.store.accounts().map((a) => a.id)).toEqual(['my-hdfc']);
    expect(ids(me.storage.store.entries())).toEqual(['r1']);
    await syncNow(me.env);
    await syncNow(mom.env);
    expect(server.rows.size).toBe(before + 0);
    expect(ids(mom.storage.store.entries())).toEqual(['m1']);
  });

  it('refuses a code that is no invite, my own Tijori, or another project', async () => {
    const { me, mom } = await setup();
    await expect(addWatch(me.env, makePhoneCode(CONFIG), 'x', 'M')).rejects.toThrow(/not an invite/);
    await expect(addWatch(me.env, makePhoneCode({ ...CONFIG, url: 'https://other.supabase.co' }, 'inv'), 'x', 'M')).rejects.toThrow(/different project/);
    const { conn } = await connect(me.env);
    const own = makePhoneCode(CONFIG, await createInvite(conn, linkedVault(me.env.settings)!.id, 'member'));
    await expect(addWatch(me.env, own, 'meri tijori 123', 'Me')).rejects.toThrow(/your own Tijori/);
    void mom;
  });

  it('says so when she stops sharing', async () => {
    const { server, me, code, vault } = await setup();
    await addWatch(me.env, code, 'mummy ki tijori', 'Mummy');
    server.members = server.members.filter((m) => !(m.vault_id === vault && m.user_id === 'user-raghav@gmail.com'));
    await syncWatched(me.env);
    expect(watchStatus(me.env.settings, vault)?.error).toMatch(/no longer shares/);
    expect(ids(me.storage.store.entries())).toEqual(['m1', 'r1']);
  });
});
