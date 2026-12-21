import type { HttpFetch } from '../brokers';
import { CloudError, type CloudConfig } from './auth';
import type { KeyLock } from './vault-key';

export type Role = 'owner' | 'member' | 'viewer';
export const canWrite = (role: Role): boolean => role !== 'viewer';

export interface VaultInfo {
  id: string;
  name: string;
  role: Role;
  lock: KeyLock;
}

export interface Member {
  userId: string;
  role: Role;
  email: string;
  name: string;
  joinedAt: string;
}

/** One synced row as the server holds it: the body is sealed, the server cannot read it. */
export interface RemoteRow {
  kind: string;
  id: string;
  body: string;
  deleted: boolean;
  seq: number;
}
export type PushRow = Omit<RemoteRow, 'seq'>;

export interface Conn {
  config: CloudConfig;
  token: string;
  http: HttpFetch;
}

export const PULL_PAGE = 500;
export const PUSH_PAGE = 200;

/** One REST call to the project, with the sign-in. Turns refusals into plain CloudErrors. */
export async function call(c: Conn, path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<unknown> {
  const res = await c.http(`${c.config.url}/rest/v1/${path}`, {
    method: init.method ?? 'GET',
    headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json', ...(init.prefer ? { Prefer: init.prefer } : {}) },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  let b: unknown = null;
  try {
    b = await res.json();
  } catch {
    /* empty answer */
  }
  if (!res.ok) {
    const o = (typeof b === 'object' && b !== null ? b : {}) as { message?: unknown; code?: unknown };
    const msg = typeof o.message === 'string' && o.message ? o.message : `HTTP ${res.status}`;
    // PGRST301: the token is expired or not accepted. 42501: the database rules said no.
    if (res.status === 401 || o.code === 'PGRST301') throw new CloudError('Sign in again to keep syncing.', res.status, true);
    if (res.status === 403 || o.code === '42501') throw new CloudError('You are not allowed to do this in this Tijori.', res.status);
    throw new CloudError(`Cloud: ${msg}`, res.status);
  }
  return b;
}

const q = encodeURIComponent;
const asRole = (r: unknown): Role => (r === 'owner' || r === 'viewer' ? r : 'member');
const asLock = (v: { key_salt?: unknown; key_wrap?: unknown; key_rounds?: unknown }): KeyLock => ({ salt: String(v.key_salt ?? ''), wrap: String(v.key_wrap ?? ''), rounds: Number(v.key_rounds) || 0 });

/** Every family Tijori this person belongs to. */
export async function myVaults(c: Conn, userId: string): Promise<VaultInfo[]> {
  const rows = (await call(c, `vault_members?user_id=eq.${q(userId)}&select=role,vaults(id,name,key_salt,key_wrap,key_rounds)`)) as {
    role: unknown;
    vaults: { id: string; name: string; key_salt?: unknown; key_wrap?: unknown; key_rounds?: unknown } | null;
  }[];
  return (rows ?? []).filter((r) => r.vaults).map((r) => ({ id: r.vaults!.id, name: r.vaults!.name, role: asRole(r.role), lock: asLock(r.vaults!) }));
}

/** Makes a new family Tijori with this person as owner. Returns its id. */
export async function createVault(c: Conn, name: string, lock: KeyLock): Promise<string> {
  return String(await call(c, 'rpc/create_vault', { method: 'POST', body: { p_name: name, p_key_salt: lock.salt, p_key_wrap: lock.wrap, p_key_rounds: lock.rounds } }));
}

/** Owner only: puts a new lock (a new passphrase) on the family key. Throws when the database changed nothing. */
export async function setVaultLock(c: Conn, vaultId: string, lock: KeyLock): Promise<void> {
  try {
    await call(c, 'rpc/set_vault_lock', { method: 'POST', body: { p_vault: vaultId, p_key_salt: lock.salt, p_key_wrap: lock.wrap, p_key_rounds: lock.rounds } });
  } catch (e) {
    // An older database has no such function yet: say what to do, not a bare 404.
    if (e instanceof CloudError && e.status === 404) throw new CloudError('Run supabase/schema.sql again in the Supabase SQL editor, then try again. It adds the step that changes the passphrase.', 404);
    if (e instanceof CloudError && e.status === 403) throw new CloudError('Only the owner can change the passphrase.', 403);
    throw e;
  }
}

/** Uses a one-time invite. Returns the id of the Tijori joined. */
export async function joinVault(c: Conn, invite: string): Promise<string> {
  return String(await call(c, 'rpc/join_vault', { method: 'POST', body: { p_token: invite } }));
}

/** Owner only: a one-time invite, good for seven days. */
export async function createInvite(c: Conn, vaultId: string, role: Exclude<Role, 'owner'>): Promise<string> {
  return String(await call(c, 'rpc/create_invite', { method: 'POST', body: { p_vault: vaultId, p_role: role } }));
}

export async function members(c: Conn, vaultId: string): Promise<Member[]> {
  const rows = (await call(c, `vault_members?vault_id=eq.${q(vaultId)}&select=user_id,role,email,name,joined_at&order=joined_at.asc`)) as { user_id: string; role: unknown; email: string | null; name: string | null; joined_at: string }[];
  return (rows ?? []).map((r) => ({ userId: r.user_id, role: asRole(r.role), email: r.email ?? '', name: r.name ?? '', joinedAt: r.joined_at }));
}

/** Owner removes someone, or a member leaves. The database rules decide which is allowed. */
export async function removeMember(c: Conn, vaultId: string, userId: string): Promise<void> {
  await call(c, `vault_members?vault_id=eq.${q(vaultId)}&user_id=eq.${q(userId)}`, { method: 'DELETE' });
}

/** Owner only. */
export async function setRole(c: Conn, vaultId: string, userId: string, role: Exclude<Role, 'owner'>): Promise<void> {
  await call(c, `vault_members?vault_id=eq.${q(vaultId)}&user_id=eq.${q(userId)}`, { method: 'PATCH', body: { role } });
}

/** Every row changed after `afterSeq`, oldest change first, read page by page. */
export async function pullRows(c: Conn, vaultId: string, afterSeq: number): Promise<RemoteRow[]> {
  const out: RemoteRow[] = [];
  let after = afterSeq;
  for (;;) {
    const page = ((await call(c, `records?vault_id=eq.${q(vaultId)}&seq=gt.${after}&order=seq.asc&limit=${PULL_PAGE}&select=kind,id,body,deleted,seq`)) ?? []) as RemoteRow[];
    for (const r of page) out.push({ kind: r.kind, id: r.id, body: r.body ?? '', deleted: r.deleted === true, seq: Number(r.seq) });
    if (page.length < PULL_PAGE) return out;
    after = Number(page[page.length - 1]!.seq);
  }
}

/** Saves rows, new or changed, in chunks. */
export async function pushRows(c: Conn, vaultId: string, rows: readonly PushRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += PUSH_PAGE) {
    const chunk = rows.slice(i, i + PUSH_PAGE).map((r) => ({ vault_id: vaultId, kind: r.kind, id: r.id, body: r.body, deleted: r.deleted }));
    await call(c, 'records?on_conflict=vault_id,kind,id', { method: 'POST', body: chunk, prefer: 'resolution=merge-duplicates,return=minimal' });
  }
}
