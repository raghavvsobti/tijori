import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Account, type Entry } from '@tijori/core';
import { memoryStorage, type AppStorage } from '@tijori/capture';
import { wipeAll } from '../backup';
import { readJson, writeJson } from '../persisted';
import { createInvite, members, removeMember, setRole } from './api';
import { makePhoneCode, readPhoneCode } from './auth';
import { CONFIG_KEY, PENDING_KEY, SESSION_KEY, VAULT_KEY, beginSignIn, changePassphrase, connect, createAndLink, finishSignIn, linkedVault, listVaults, openAndLink, signOut, syncNow, unlink, type CloudEnv } from './cloud';
import { FakeCloud } from './fake-server';
import { subtlePort } from './port-subtle';
import { WrongPassphrase } from './vault-key';

const CONFIG = { url: 'https://abc.supabase.co', anonKey: 'anon-key-anon-key-anon-key-anon' };
const acct = (id: string, institution = 'HDFC'): Account => ({ id, profileId: 'me', currency: 'INR', kind: 'bank', institution, smsSenders: ['HDFCBK'] });
const entry = (id: string, minor: number, accountId = 'acc1'): Entry => ({ id, accountId, kind: 'expense', money: { minor, currency: 'INR' }, occurredAt: `2026-12-0${(minor % 9) + 1}T10:00`, source: 'manual', merchant: `Shop ${id}` });

interface Phone {
  env: CloudEnv;
  storage: AppStorage;
  refreshed: () => number;
  clock: { t: number };
}

function phone(server: FakeCloud, seed?: Parameters<typeof memoryStorage>[0]): Phone {
  const storage = memoryStorage(seed ?? { accounts: [], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [] });
  let refreshed = 0;
  const clock = { t: 1_800_000_000 };
  const env: CloudEnv = {
    settings: storage.settings,
    store: () => storage.store,
    refresh: () => void refreshed++,
    reset: (s) => void storage.replace(s),
    http: server.http,
    port: subtlePort,
    nowSeconds: () => clock.t,
  };
  writeJson(storage.settings, CONFIG_KEY, CONFIG);
  return { env, storage, refreshed: () => refreshed, clock };
}

async function signedIn(server: FakeCloud, p: Phone, email: string, invite?: string) {
  const url = beginSignIn(p.env, CONFIG, undefined, invite);
  expect(url).toContain('https://abc.supabase.co/auth/v1/authorize?provider=google&redirect_to=tijori%3A%2F%2Fcloud&code_challenge=');
  await finishSignIn(p.env, server.signIn(email));
}

const ids = (p: Phone) =>
  p.storage.store
    .entries()
    .map((e) => e.id)
    .sort();

describe('cloud sync, end to end against a stand-in server', () => {
  it('owner uploads, a family member joins with an invite and both stay in step', async () => {
    const server = new FakeCloud();
    const dad = phone(server, { accounts: [acct('acc1')], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [entry('e1', 100), entry('e2', 250)] });
    writeJson(dad.storage.settings, 'budgets', [{ categoryId: 'food', currency: 'INR', limitMinor: 500000 }]);
    writeJson(dad.storage.settings, 'appLock', { on: true });
    writeJson(dad.storage.settings, 'brokerKeys', { zerodha: { apiKey: 'k', secret: 's' } });
    await signedIn(server, dad, 'dad@gmail.com');
    expect(await listVaults(dad.env)).toEqual([]);
    const first = await createAndLink(dad.env, 'Sobti family', 'ghar ki tijori');
    expect(first.ok).toBe(true);
    expect(first.sent).toBeGreaterThan(3);

    // The server holds no readable money data, no lock setting and no broker secret.
    const stored = JSON.stringify([...server.rows.values()]);
    for (const leak of ['Shop e1', 'HDFC', 'limitMinor', 'apiKey']) expect(stored).not.toContain(leak);
    expect([...server.rows.values()].some((r) => r.id === 'appLock' || r.id === 'brokerKeys')).toBe(false);
    expect(JSON.stringify([...server.vaults.values()])).not.toContain(linkedVault(dad.env.settings)!.keyHex);

    // Invite, as one code to paste on the other phone.
    const { conn } = await connect(dad.env);
    const vaultId = linkedVault(dad.env.settings)!.id;
    const code = makePhoneCode(CONFIG, await createInvite(conn, vaultId, 'member'));
    const got = readPhoneCode(code)!;
    expect(got.config).toEqual(CONFIG);

    const mom = phone(server, { accounts: [acct('old', 'Old bank')], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [entry('stale', 5, 'old')] });
    writeJson(mom.storage.settings, 'appLock', { on: false });
    await signedIn(server, mom, 'mom@gmail.com', got.invite);
    const list = await listVaults(mom.env);
    expect(list.map((v) => [v.name, v.role])).toEqual([['Sobti family', 'member']]);
    expect(readJson(mom.env.settings, PENDING_KEY, null)).toBeNull();
    await expect(openAndLink(mom.env, list[0]!, 'wrong words')).rejects.toBeInstanceOf(WrongPassphrase);
    expect(ids(mom)).toEqual(['stale']);
    const joined = await openAndLink(mom.env, list[0]!, 'ghar ki tijori');
    expect(joined.ok).toBe(true);
    expect(ids(mom)).toEqual(['e1', 'e2']);
    expect(mom.storage.store.accounts().map((a) => a.id)).toEqual(['acc1']);
    expect(readJson(mom.storage.settings, 'budgets', [])).toHaveLength(1);
    expect(readJson<{ on: boolean }>(mom.storage.settings, 'appLock', { on: true }).on).toBe(false);
    expect((await syncNow(mom.env))!.sent).toBe(0);

    // Changes go both ways.
    mom.storage.store.saveEntry(entry('m1', 999));
    mom.storage.store.deleteEntry('e2');
    writeJson(mom.storage.settings, 'budgets', []);
    expect((await syncNow(mom.env))!.sent).toBe(3);
    dad.storage.store.saveEntry(entry('d1', 42));
    const back = (await syncNow(dad.env))!;
    expect(back).toMatchObject({ ok: true, sent: 1, received: 3 });
    expect(ids(dad)).toEqual(['d1', 'e1', 'm1']);
    expect(readJson(dad.storage.settings, 'budgets', ['x'])).toEqual([]);
    expect(dad.refreshed()).toBe(1);
    await syncNow(mom.env);
    expect(ids(mom)).toEqual(['d1', 'e1', 'm1']);
    expect(mom.storage.store.entries().find((e) => e.id === 'd1')).toEqual(entry('d1', 42));

    // Quiet when nothing changed.
    const before = server.calls.length;
    expect(await syncNow(dad.env)).toMatchObject({ ok: true, sent: 0, received: 0 });
    expect(server.calls.slice(before)).toEqual(['GET /rest/v1/records']);
  });

  it('a viewer reads and cannot change the family data. The owner can promote or remove', async () => {
    const server = new FakeCloud();
    const dad = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: [entry('e1', 100)] });
    await signedIn(server, dad, 'dad@gmail.com');
    await createAndLink(dad.env, 'Family', 'passphrase one');
    const { conn } = await connect(dad.env);
    const vaultId = linkedVault(dad.env.settings)!.id;

    const kid = phone(server);
    await signedIn(server, kid, 'kid@gmail.com', await createInvite(conn, vaultId, 'viewer'));
    const [v] = await listVaults(kid.env);
    await openAndLink(kid.env, v!, 'passphrase one');
    kid.storage.store.saveEntry(entry('k1', 7));
    expect(await syncNow(kid.env)).toMatchObject({ ok: true, sent: 0, heldBack: 1 });
    await syncNow(dad.env);
    expect(ids(dad)).toEqual(['e1']);

    expect((await members(conn, vaultId)).map((m) => [m.email, m.role])).toEqual([
      ['dad@gmail.com', 'owner'],
      ['kid@gmail.com', 'viewer'],
    ]);
    await setRole(conn, vaultId, 'user-kid@gmail.com', 'member');
    expect(await syncNow(kid.env, { checkRole: true })).toMatchObject({ ok: true, sent: 1 });
    expect(linkedVault(kid.env.settings)!.role).toBe('member');

    await removeMember(conn, vaultId, 'user-kid@gmail.com');
    kid.storage.store.saveEntry(entry('k2', 8));
    const refused = (await syncNow(kid.env))!;
    expect(refused.ok).toBe(false);
    expect(refused.error).toMatch(/not allowed/);
    const gone = (await syncNow(kid.env, { checkRole: true }))!;
    expect(gone.error).toMatch(/no longer in this family/);
    expect(linkedVault(kid.env.settings)).toBeNull();
    expect(ids(kid)).toEqual(['e1', 'k1', 'k2']);
    expect(await syncNow(kid.env)).toBeNull();
  });

  it('an invite works once', async () => {
    const server = new FakeCloud();
    const dad = phone(server);
    await signedIn(server, dad, 'dad@gmail.com');
    await createAndLink(dad.env, 'Family', 'passphrase one');
    const { conn } = await connect(dad.env);
    const invite = await createInvite(conn, linkedVault(dad.env.settings)!.id, 'member');
    const a = phone(server);
    await signedIn(server, a, 'a@gmail.com', invite);
    expect(await listVaults(a.env)).toHaveLength(1);
    const b = phone(server);
    await signedIn(server, b, 'b@gmail.com', invite);
    await expect(listVaults(b.env)).rejects.toThrow(/used or expired/);
    expect(readJson(b.env.settings, PENDING_KEY, null)).toBeNull();
    expect(await listVaults(b.env)).toEqual([]);
  });

  it('the same person opens the Tijori on a second phone without an invite', async () => {
    const server = new FakeCloud();
    const one = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: [entry('e1', 100)] });
    await signedIn(server, one, 'me@gmail.com');
    await createAndLink(one.env, 'Mine', 'passphrase one');
    const two = phone(server);
    await signedIn(server, two, 'me@gmail.com');
    const [v] = await listVaults(two.env);
    expect(v!.role).toBe('owner');
    await openAndLink(two.env, v!, 'passphrase one');
    expect(ids(two)).toEqual(['e1']);
  });

  it('the owner changes the passphrase from a linked phone. New phones need the new one, linked phones keep working', async () => {
    const server = new FakeCloud();
    const one = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: [entry('e1', 100)] });
    await signedIn(server, one, 'me@gmail.com');
    await createAndLink(one.env, 'Mine', 'passphrase one');
    await changePassphrase(one.env, 'passphrase two');
    const two = phone(server);
    await signedIn(server, two, 'me@gmail.com');
    const [v] = await listVaults(two.env);
    await expect(openAndLink(two.env, v!, 'passphrase one')).rejects.toBeInstanceOf(WrongPassphrase);
    await openAndLink(two.env, v!, 'passphrase two');
    expect(ids(two)).toEqual(['e1']);
    expect((await syncNow(one.env))!.ok).toBe(true);
  });

  it('someone who is not the owner cannot change the passphrase', async () => {
    const server = new FakeCloud();
    const one = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: [entry('e1', 100)] });
    await signedIn(server, one, 'me@gmail.com');
    await createAndLink(one.env, 'Mine', 'passphrase one');
    const { conn } = await connect(one.env);
    const two = phone(server);
    await signedIn(server, two, 'mom@gmail.com', await createInvite(conn, linkedVault(one.storage.settings)!.id, 'member'));
    const [v] = await listVaults(two.env);
    await openAndLink(two.env, v!, 'passphrase one');
    await expect(changePassphrase(two.env, 'passphrase two')).rejects.toThrow('Only the owner');
    await openAndLink(phone(server).env, v!, 'passphrase one').catch(() => undefined);
  });

  it('renews the sign-in when it runs out, and asks to sign in again when that is refused', async () => {
    const server = new FakeCloud();
    const p = phone(server, { accounts: [], categories: [], rules: [], entries: [entry('e1', 1)] });
    await signedIn(server, p, 'me@gmail.com');
    await createAndLink(p.env, 'Mine', 'passphrase one');
    p.clock.t += 3600;
    const before = server.calls.length;
    expect((await syncNow(p.env))!.ok).toBe(true);
    expect(server.calls.slice(before)[0]).toBe('POST /auth/v1/token');
    server.refresh.clear();
    p.clock.t += 3600;
    const out = (await syncNow(p.env))!;
    expect(out).toMatchObject({ ok: false, needsLogin: true });
    expect(readJson(p.env.settings, SESSION_KEY, null)).toBeNull();
    expect(linkedVault(p.env.settings)).not.toBeNull();
    // Signing in again picks up where it stopped.
    await signedIn(server, p, 'me@gmail.com');
    p.storage.store.saveEntry(entry('e2', 2));
    expect(await syncNow(p.env)).toMatchObject({ ok: true, sent: 1 });
  });

  it('reports being offline and loses nothing', async () => {
    const server = new FakeCloud();
    const p = phone(server, { accounts: [], categories: [], rules: [], entries: [entry('e1', 1)] });
    await signedIn(server, p, 'me@gmail.com');
    await createAndLink(p.env, 'Mine', 'passphrase one');
    server.offline = true;
    p.storage.store.saveEntry(entry('e2', 2));
    expect(await syncNow(p.env)).toMatchObject({ ok: false, error: 'Network request failed' });
    server.offline = false;
    expect(await syncNow(p.env)).toMatchObject({ ok: true, sent: 1 });
  });

  it('erasing a phone unlinks it first, so the family copy is not emptied', async () => {
    const server = new FakeCloud();
    const p = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: Array.from({ length: 30 }, (_, i) => entry(`e${i}`, i + 1)) });
    await signedIn(server, p, 'me@gmail.com');
    await createAndLink(p.env, 'Mine', 'passphrase one');
    const rows = server.rows.size;
    wipeAll({ reset: (s) => void p.storage.replace(s), settings: p.storage.settings });
    expect(await syncNow(p.env)).toBeNull();
    expect(server.rows.size).toBe(rows);
    expect([...server.rows.values()].some((r) => r.deleted)).toBe(false);
  });

  it('stops and asks when a linked phone suddenly has almost nothing', async () => {
    const server = new FakeCloud();
    const p = phone(server, { accounts: [acct('acc1')], categories: [], rules: [], entries: Array.from({ length: 30 }, (_, i) => entry(`e${i}`, i + 1)) });
    await signedIn(server, p, 'me@gmail.com');
    await createAndLink(p.env, 'Mine', 'passphrase one');
    p.storage.replace({ accounts: [acct('acc1')], categories: [], rules: [], entries: [] });
    const out = (await syncNow(p.env))!;
    expect(out).toMatchObject({ ok: false, massDelete: 30 });
    expect([...server.rows.values()].some((r) => r.deleted)).toBe(false);
    expect(await syncNow(p.env, { allowMassDelete: true })).toMatchObject({ ok: true, sent: 30 });
  });

  it('unlink and sign out leave the data on the phone', async () => {
    const server = new FakeCloud();
    const p = phone(server, { accounts: [], categories: [], rules: [], entries: [entry('e1', 1)] });
    await signedIn(server, p, 'me@gmail.com');
    await createAndLink(p.env, 'Mine', 'passphrase one');
    unlink(p.env.settings);
    expect(await syncNow(p.env)).toBeNull();
    expect(readJson(p.env.settings, SESSION_KEY, null)).not.toBeNull();
    await signOut(p.env);
    expect(readJson(p.env.settings, SESSION_KEY, null)).toBeNull();
    expect(readJson(p.env.settings, VAULT_KEY, null)).toBeNull();
    expect(readJson(p.env.settings, CONFIG_KEY, null)).toEqual(CONFIG);
    expect(ids(p)).toEqual(['e1']);
  });
});
