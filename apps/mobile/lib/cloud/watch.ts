import type { Account, Category, Entry } from '@tijori/core';
import type { CaptureStore, Settings } from '@tijori/capture';
import { nowLocal } from '../clock';
import { readJson, writeJson } from '../persisted';
import { isPersonAccount, personTag } from '../people';
import { canWrite, joinVault, myVaults, pullRows, pushRows, type Role } from './api';
import { CloudError, readPhoneCode } from './auth';
import { CONFIG_KEY, cloudConfig, connect, type CloudEnv, type CloudStatus } from './cloud';
import { parsed } from './local';
import { canon, freshState, runSync, type Kind, type LocalRec, type SyncState } from './sync';
import { openText, openVaultKey, sealText } from './vault-key';

export const WATCH_KEY = 'cloudWatch';
export const WATCH_STATE_KEY = 'cloudWatchState';

/** Another person's Tijori this phone follows and keeps up to date: their accounts and entries, under their name. */
export interface Watched {
  id: string;
  /** What this phone calls them, like Mummy. */
  label: string;
  role: Role;
  keyHex: string;
}

interface WatchState {
  sync: SyncState;
  status?: CloudStatus;
}

/** What goes to their Tijori: their accounts (as their phone writes them) and every entry on those accounts. */
const PUSH: readonly Kind[] = ['account', 'entry'];

export const watchedList = (s: Settings): Watched[] => readJson<Watched[]>(s, WATCH_KEY, []);
const states = (s: Settings): Record<string, WatchState> => readJson<Record<string, WatchState>>(s, WATCH_STATE_KEY, {});
export const watchStatus = (s: Settings, id: string): CloudStatus | undefined => states(s)[id]?.status;

/** Their rows as their own phone holds them: an account here carries their tag, on their phone 'me'. */
export function watchSnapshot(store: Pick<CaptureStore, 'accounts' | 'entries'>, vaultId: string): LocalRec[] {
  const tag = personTag(vaultId);
  const theirs = store.accounts().filter((a) => a.profileId === tag);
  const ids = new Set(theirs.map((a) => a.id));
  const out: LocalRec[] = theirs.map((a) => ({ kind: 'account', id: a.id, json: canon({ ...a, profileId: 'me' }) }));
  for (const e of store.entries()) if (ids.has(e.accountId)) out.push({ kind: 'entry', id: e.id, json: canon(e) });
  return out;
}

/** Writes their changes here. Returns the entries that are new on this phone. Their categories come in only where this phone has none of that id. */
export function applyWatched(store: CaptureStore, vaultId: string, upserts: readonly LocalRec[], removes: readonly { kind: Kind; id: string }[]): Entry[] {
  const tag = personTag(vaultId);
  const fresh: Entry[] = [];
  for (const r of removes) {
    if (r.kind === 'entry') store.deleteEntry(r.id);
    else if (r.kind === 'account') {
      for (const e of [...store.entries()]) if (e.accountId === r.id) store.deleteEntry(e.id);
      store.removeAccount(r.id);
    }
  }
  const known = new Set(store.entries().map((e) => e.id));
  const cats = new Set(store.categories().map((c) => c.id));
  const order: Record<string, number> = { account: 0, category: 1, entry: 2 };
  for (const rec of [...upserts].filter((u) => u.kind in order).sort((a, b) => order[a.kind]! - order[b.kind]!)) {
    const o = parsed(rec);
    if (!o) continue;
    if (rec.kind === 'account') store.saveAccount({ ...(o as Account), profileId: tag });
    else if (rec.kind === 'category') {
      if (!cats.has(rec.id)) store.saveCategory(o as Category);
    } else {
      const e = o as Entry;
      store.deleteEntry(e.id);
      store.saveEntry(e);
      if (!known.has(e.id)) fresh.push(e);
    }
  }
  return fresh;
}

export interface WatchEnv extends CloudEnv {
  /** Told about each entry another phone added for a watched person, after the first download. */
  onWatchedEntry?: (label: string, entry: Entry, account: Account | undefined) => void;
}

/**
 * Follows another person's Tijori with the code and passphrase they gave. Their Tijori must be in the same project.
 * Signs this phone in to it with the invite, opens it with the passphrase and downloads their accounts and entries.
 */
export async function addWatch(env: WatchEnv, code: string, passphrase: string, label: string): Promise<Watched> {
  const got = readPhoneCode(code);
  if (!got?.invite) throw new CloudError('This is not an invite code. Ask them for a new one from Family sync, Make an invite code.');
  const mine = cloudConfig(env.settings);
  if (mine && mine.url !== got.config.url) throw new CloudError('This invite is for a different project than the one this phone uses.');
  if (!mine) writeJson(env.settings, CONFIG_KEY, got.config);
  const { conn, session } = await connect(env);
  const id = await joinVault(conn, got.invite);
  const info = (await myVaults(conn, session.userId)).find((v) => v.id === id);
  if (!info) throw new CloudError('Joined, but the Tijori did not show up. Try again.');
  if (info.role === 'owner') throw new CloudError('This is your own Tijori. Open it from Family sync instead.');
  const keyHex = await openVaultKey(env.port, passphrase, info.lock);
  const w: Watched = { id, label: label.trim() || info.name, role: info.role, keyHex };
  writeJson(env.settings, WATCH_KEY, [...watchedList(env.settings).filter((x) => x.id !== id), w]);
  await syncWatched(env);
  return w;
}

/** Stops following someone. Their accounts and entries leave this phone. Their Tijori is not touched. */
export function removeWatch(env: Pick<CloudEnv, 'settings' | 'store' | 'refresh'>, id: string): void {
  const store = env.store();
  const tag = personTag(id);
  const gone = new Set(
    store
      .accounts()
      .filter((a) => a.profileId === tag)
      .map((a) => a.id),
  );
  for (const e of [...store.entries()]) if (gone.has(e.accountId)) store.deleteEntry(e.id);
  for (const a of gone) store.removeAccount(a);
  writeJson(
    env.settings,
    WATCH_KEY,
    watchedList(env.settings).filter((x) => x.id !== id),
  );
  const st = states(env.settings);
  delete st[id];
  writeJson(env.settings, WATCH_STATE_KEY, st);
  env.refresh();
}

/** Forgets how far each watched Tijori was read, so the next round downloads everything again (after this phone's ledger was replaced). */
export function resetWatched(settings: Settings): void {
  writeJson(settings, WATCH_STATE_KEY, {});
}

let running: Promise<void> | null = null;

/** One round for every watched person: their changes come here, changes made here for them go back. */
export function syncWatched(env: WatchEnv): Promise<void> {
  if (running) return running;
  running = roundAll(env).finally(() => {
    running = null;
  });
  return running;
}

async function roundAll(env: WatchEnv): Promise<void> {
  const list = watchedList(env.settings);
  if (!list.length || !cloudConfig(env.settings)) return;
  let conn: Awaited<ReturnType<typeof connect>>['conn'];
  let session: Awaited<ReturnType<typeof connect>>['session'];
  const all = states(env.settings);
  const at = nowLocal();
  try {
    ({ conn, session } = await connect(env));
  } catch (e) {
    for (const w of list) all[w.id] = { sync: all[w.id]?.sync ?? freshState(), status: fail(at, e) };
    writeJson(env.settings, WATCH_STATE_KEY, all);
    return;
  }
  // Roles change and people are removed: read who this phone still is in each.
  let roles: Map<string, Role> | null = null;
  try {
    roles = new Map((await myVaults(conn, session.userId)).map((v) => [v.id, v.role]));
  } catch {
    roles = null;
  }
  let wrote = false;
  for (const w of list) {
    const prev = all[w.id]?.sync ?? freshState();
    const role = roles?.get(w.id) ?? (roles ? null : w.role);
    if (!role) {
      all[w.id] = { sync: prev, status: { at, ok: false, sent: 0, received: 0, error: `${w.label} no longer shares with you. Their data stays here until you remove them.` } };
      continue;
    }
    try {
      const out = await runSync({
        local: watchSnapshot(env.store(), w.id),
        state: prev,
        canWrite: canWrite(role),
        pushKinds: PUSH,
        pull: (after) => pullRows(conn, w.id, after),
        push: (rows) => pushRows(conn, w.id, rows),
        seal: (p) => sealText(env.port, w.keyHex, p),
        open: (s) => openText(env.port, w.keyHex, s),
      });
      const fresh = applyWatched(env.store(), w.id, out.upserts, out.removes);
      if (out.upserts.length || out.removes.length) wrote = true;
      // The first download brings their whole history: no alerts for that.
      if (prev.seq > 0 && env.onWatchedEntry) {
        const accounts = env.store().accounts();
        for (const e of fresh)
          env.onWatchedEntry(
            w.label,
            e,
            accounts.find((a) => a.id === e.accountId),
          );
      }
      all[w.id] = { sync: out.state, status: { at, ok: true, sent: out.pushed, received: out.upserts.length + out.removes.length, ...(out.heldBack ? { heldBack: out.heldBack } : {}) } };
    } catch (e) {
      all[w.id] = { sync: prev, status: fail(at, e) };
    }
  }
  writeJson(env.settings, WATCH_STATE_KEY, all);
  if (wrote) env.refresh();
}

const fail = (at: string, e: unknown): CloudStatus => ({ at, ok: false, sent: 0, received: 0, error: e instanceof Error ? e.message : String(e), ...(e instanceof CloudError && e.needsLogin ? { needsLogin: true } : {}) });

/** True when this account is someone else's this phone keeps for them. */
export const isWatchedAccount = isPersonAccount;
