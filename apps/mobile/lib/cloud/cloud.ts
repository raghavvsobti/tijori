import { logEvent } from './audit';
import type { CaptureStore, Settings, StoreSeed } from '@tijori/capture';
import type { HttpFetch } from '../brokers';
import { nowLocal } from '../clock';
import { readJson, touch, writeJson } from '../persisted';
import { canWrite, createVault, joinVault, setVaultLock, myVaults, pullRows, pushRows, type Conn, type Role, type VaultInfo } from './api';
import { CloudError, exchangeCode, googleSignInUrl, newPkce, refreshSession, sessionStale, signOutRemote, type CloudConfig, type CloudSession } from './auth';
import { SHARED_SETTINGS, applyChanges, snapshot, toSeed } from './local';
import type { CryptoPort } from './port';
import { MassDelete, freshState, runSync, type SyncState } from './sync';
import { newVaultKey, openText, openVaultKey, relockVaultKey, sealText } from './vault-key';
import { put } from '../backup';

export const CONFIG_KEY = 'cloudConfig';
export const SESSION_KEY = 'cloudSession';
export const VAULT_KEY = 'cloudVault';
export const STATE_KEY = 'cloudState';
export const STATUS_KEY = 'cloudStatus';
export const PENDING_KEY = 'cloudPending';

/** The family Tijori this phone is linked to, with the data key that opens its rows. */
export interface LinkedVault {
  id: string;
  name: string;
  role: Role;
  keyHex: string;
}

export interface CloudStatus {
  /** Local YYYY-MM-DDTHH:mm of the last try. */
  at: string;
  ok: boolean;
  error?: string;
  sent: number;
  received: number;
  /** Changes kept on this phone because this person may only read. */
  heldBack?: number;
  /** Set when sync stopped to ask before deleting this many rows for everyone. */
  massDelete?: number;
  needsLogin?: boolean;
}

/** A sign-in that left for the browser and has not come back yet. */
export interface Pending {
  verifier: string;
  invite?: string;
}

/** What sync needs from the app. Passed in, so tests run it with a stand-in server and store. */
export interface CloudEnv {
  settings: Settings;
  store: () => CaptureStore;
  /** Redraw screens after rows from other phones were written. */
  refresh: () => void;
  /** Swap the whole ledger (joining a family). */
  reset: (seed: StoreSeed) => void;
  http: HttpFetch;
  port: CryptoPort;
  nowSeconds: () => number;
}

const read = <T>(s: Settings, key: string): T | null => readJson<T | null>(s, key, null);

export const cloudConfig = (s: Settings) => read<CloudConfig>(s, CONFIG_KEY);
export const cloudSession = (s: Settings) => read<CloudSession>(s, SESSION_KEY);
export const linkedVault = (s: Settings) => read<LinkedVault>(s, VAULT_KEY);

/** Starts Google sign-in: keeps the one-time secret (and an invite, if the person came with one) and returns the page to open. */
export function beginSignIn(env: Pick<CloudEnv, 'settings' | 'port'>, config: CloudConfig, redirect?: string, invite?: string): string {
  const { verifier, challenge } = newPkce(env.port);
  writeJson<Pending>(env.settings, PENDING_KEY, invite ? { verifier, invite } : { verifier });
  return googleSignInUrl(config, challenge, redirect);
}

/** Finishes sign-in with the code from the app link. */
export async function finishSignIn(env: Pick<CloudEnv, 'settings' | 'http' | 'nowSeconds'>, code: string): Promise<CloudSession> {
  const config = cloudConfig(env.settings);
  const pending = read<Pending>(env.settings, PENDING_KEY);
  if (!config || !pending) throw new CloudError('Start the sign-in again from this screen.');
  const session = await exchangeCode(config, code, pending.verifier, env.nowSeconds(), env.http);
  writeJson(env.settings, SESSION_KEY, session);
  // The secret is spent. An invite stays until it is used.
  if (pending.invite) writeJson<Pending>(env.settings, PENDING_KEY, { verifier: '', invite: pending.invite });
  else clear(env.settings, PENDING_KEY);
  return session;
}

function clear(s: Settings, key: string): void {
  s.set(key, '');
  touch(key);
}

/** A working connection, with the access token renewed when it is about to run out. */
export async function connect(env: Pick<CloudEnv, 'settings' | 'http' | 'nowSeconds'>): Promise<{ conn: Conn; session: CloudSession }> {
  const config = cloudConfig(env.settings);
  let session = cloudSession(env.settings);
  if (!config) throw new CloudError('Cloud sync is not set up on this phone.');
  if (!session) throw new CloudError('Sign in with Google to sync.', 0, true);
  if (sessionStale(session, env.nowSeconds())) {
    try {
      session = await refreshSession(config, session, env.nowSeconds(), env.http);
    } catch (e) {
      if (e instanceof CloudError && e.needsLogin) clear(env.settings, SESSION_KEY);
      throw e;
    }
    writeJson(env.settings, SESSION_KEY, session);
  }
  return { conn: { config, token: session.accessToken, http: env.http }, session };
}

/** The family Tijoris this person may open. A waiting invite is used first, so the new one is in the list. */
export async function listVaults(env: Pick<CloudEnv, 'settings' | 'http' | 'nowSeconds'>): Promise<VaultInfo[]> {
  const { conn, session } = await connect(env);
  const pending = read<Pending>(env.settings, PENDING_KEY);
  if (pending?.invite) {
    try {
      await joinVault(conn, pending.invite);
      clear(env.settings, PENDING_KEY);
    } catch (e) {
      // Refused by the server (used or expired): it is no good a second time. A network failure keeps it for the next try.
      if (e instanceof CloudError && e.status >= 400 && e.status < 500) clear(env.settings, PENDING_KEY);
      throw e;
    }
  }
  return myVaults(conn, session.userId);
}

/** Starts a family Tijori from what is on this phone and uploads it. */
export async function createAndLink(env: CloudEnv, name: string, passphrase: string): Promise<CloudStatus> {
  const { conn } = await connect(env);
  const { keyHex, lock } = await newVaultKey(env.port, passphrase);
  const id = await createVault(conn, name.trim(), lock);
  writeJson<LinkedVault>(env.settings, VAULT_KEY, { id, name: name.trim(), role: 'owner', keyHex });
  env.settings.set(STATE_KEY, JSON.stringify(freshState()));
  return (await syncNow(env))!;
}

/**
 * Opens an existing family Tijori on this phone with the passphrase.
 * What the family has replaces this phone's ledger and shared settings.
 * An empty Tijori (just made, nothing uploaded) keeps this phone's data and receives it.
 */
export async function openAndLink(env: CloudEnv, vault: VaultInfo, passphrase: string): Promise<CloudStatus> {
  const keyHex = await openVaultKey(env.port, passphrase, vault.lock);
  const { conn } = await connect(env);
  // the family sees that a device opened their Tijori
  void logEvent(conn, vault.id, 'device.open');
  const rows = await pullRows(conn, vault.id, 0);
  const out = await runSync({ local: [], state: freshState(), canWrite: false, pull: async () => rows, push: async () => undefined, seal: (p) => sealText(env.port, keyHex, p), open: (s) => openText(env.port, keyHex, s) });
  const link: LinkedVault = { id: vault.id, name: vault.name, role: vault.role, keyHex };
  if (out.upserts.length === 0) {
    writeJson(env.settings, VAULT_KEY, link);
    env.settings.set(STATE_KEY, JSON.stringify(freshState()));
    return (await syncNow(env))!;
  }
  const { seed, settings } = toSeed(out.upserts);
  env.reset(seed);
  // The ledger was replaced, people this phone follows went with it: read them again from the start.
  env.settings.set('cloudWatchState', '');
  for (const k of SHARED_SETTINGS) {
    const v = settings[k];
    if (v === undefined) {
      env.settings.set(k, '');
      touch(k);
    } else put(env.settings, k, v);
  }
  writeJson(env.settings, VAULT_KEY, link);
  env.settings.set(STATE_KEY, JSON.stringify(out.state));
  const status: CloudStatus = { at: nowLocal(), ok: true, sent: 0, received: out.upserts.length };
  writeJson(env.settings, STATUS_KEY, status);
  env.refresh();
  return status;
}

/** Owner only: a new passphrase for the family Tijori. This phone holds the key, so it can lock it again. Phones already linked keep working. */
export async function changePassphrase(env: Pick<CloudEnv, 'settings' | 'http' | 'nowSeconds' | 'port'>, passphrase: string): Promise<void> {
  const vault = linkedVault(env.settings);
  if (!vault) throw new Error('This phone is not linked to a family Tijori.');
  const { conn } = await connect(env);
  await setVaultLock(conn, vault.id, await relockVaultKey(env.port, vault.keyHex, passphrase));
}

/** Stops syncing on this phone. Data here and in the cloud both stay. */
export function unlink(settings: Settings): void {
  for (const k of [VAULT_KEY, STATE_KEY, STATUS_KEY]) clear(settings, k);
}

/** Signs out and unlinks. The project address stays, so signing back in is one tap. */
export async function signOut(env: Pick<CloudEnv, 'settings' | 'http'>): Promise<void> {
  const config = cloudConfig(env.settings);
  const session = cloudSession(env.settings);
  const vault = linkedVault(env.settings);
  if (config && session && vault) await logEvent({ config, token: session.accessToken, http: env.http }, vault.id, 'device.signout');
  unlink(env.settings);
  for (const k of [SESSION_KEY, PENDING_KEY]) clear(env.settings, k);
  if (config && session) await signOutRemote(config, session, env.http);
}

let running: Promise<CloudStatus | null> | null = null;

/** One sync round. Returns null when this phone is not linked. Calls made while one runs share its result. */
export function syncNow(env: CloudEnv, opts: { allowMassDelete?: boolean; checkRole?: boolean } = {}): Promise<CloudStatus | null> {
  if (running) return running;
  running = round(env, opts).finally(() => {
    running = null;
  });
  return running;
}

async function round(env: CloudEnv, opts: { allowMassDelete?: boolean; checkRole?: boolean }): Promise<CloudStatus | null> {
  let vault = linkedVault(env.settings);
  if (!vault || !cloudConfig(env.settings)) return null;
  const done = (status: CloudStatus): CloudStatus => {
    writeJson(env.settings, STATUS_KEY, status);
    return status;
  };
  const at = nowLocal();
  try {
    const { conn, session } = await connect(env);
    if (opts.checkRole) {
      const mine = (await myVaults(conn, session.userId)).find((v) => v.id === vault!.id);
      if (!mine) {
        unlink(env.settings);
        return done({ at, ok: false, sent: 0, received: 0, error: 'You are no longer in this family Tijori. Your data stays on this phone.' });
      }
      if (mine.role !== vault.role || mine.name !== vault.name) {
        vault = { ...vault, role: mine.role, name: mine.name };
        writeJson(env.settings, VAULT_KEY, vault);
      }
    }
    const v = vault;
    const out = await runSync({
      local: snapshot(env.store(), env.settings),
      state: read<SyncState>(env.settings, STATE_KEY) ?? freshState(),
      canWrite: canWrite(v.role),
      pull: (after) => pullRows(conn, v.id, after),
      push: (rows) => pushRows(conn, v.id, rows),
      seal: (p) => sealText(env.port, v.keyHex, p),
      open: (s) => openText(env.port, v.keyHex, s),
      ...(opts.allowMassDelete ? { allowMassDelete: true } : {}),
    });
    const wrote = applyChanges(env.store(), env.settings, out.upserts, out.removes);
    env.settings.set(STATE_KEY, JSON.stringify(out.state));
    if (wrote) env.refresh();
    return done({ at, ok: true, sent: out.pushed, received: out.upserts.length + out.removes.length, ...(out.heldBack ? { heldBack: out.heldBack } : {}) });
  } catch (e) {
    if (e instanceof MassDelete) return done({ at, ok: false, sent: 0, received: 0, error: e.message, massDelete: e.count });
    const needsLogin = e instanceof CloudError && e.needsLogin;
    return done({ at, ok: false, sent: 0, received: 0, error: e instanceof Error ? e.message : String(e), ...(needsLogin ? { needsLogin: true } : {}) });
  }
}
