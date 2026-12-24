import type { Settings } from '@tijori/capture';
import { nowLocal } from '../clock';
import { CloudError } from '../cloud/auth';
import { CONFIG_KEY, cloudConfig, cloudSession, connect, type CloudEnv } from '../cloud/cloud';
import type { PushRow, RemoteRow } from '../cloud/api';
import { toHex } from '../cloud/bytes';
import { readJson, touch, writeJson } from '../persisted';
import { openText, sealText } from '../cloud/vault-key';
import { createSplitGroup, createSplitInvite, joinSplitGroup, pullSplitRows, pushSplitRows } from './api';
import { buildInviteLink, inviteMessage, parseInviteLink, type SplitInvite } from './invite';
import { isRecKind, parseRecord, recKey, recordJson, type GroupData, type RecKind, type SplitState } from './model';
import { syncRing, type Ring } from './keyring';
import { loadSplit, memberForFriend, reconcileFriends, saveSplit, stampUserId, SplitError, type Ctx } from './store';

/** Phone-only facts per group: the data key, whether the cloud has the group, and how far this phone has read. */
export interface GroupMeta {
  keyHex: string;
  onServer: boolean;
  seq: number;
  /** The cloud project the group lives in. */
  url?: string;
}
export type MetaMap = Record<string, GroupMeta>;

export interface SplitSyncStatus {
  /** Local YYYY-MM-DDTHH:mm of the last try. */
  at: string;
  ok: boolean;
  sent: number;
  received: number;
  error?: string;
  needsLogin?: boolean;
  /** Problems with single groups, by group id. Other groups still synced. */
  groupErrors?: Record<string, string>;
}

export const SPLIT_META_KEY = 'splitMeta';
export const SPLIT_STATUS_KEY = 'splitStatus';
export const SPLIT_PENDING_KEY = 'splitPending';
// These three are listed in backup.ts as SPLIT_DEVICE_KEYS: kept on this phone only, never in backups.

export type SplitEnv = Pick<CloudEnv, 'settings' | 'http' | 'port' | 'nowSeconds'>;

export const loadMeta = (s: Settings): MetaMap => readJson<MetaMap>(s, SPLIT_META_KEY, {});
const saveMeta = (s: Settings, m: MetaMap) => writeJson(s, SPLIT_META_KEY, m);

/** The meta for a group, made with a fresh random key when the group is new on this phone. */
export function ensureMeta(env: Pick<SplitEnv, 'settings' | 'port'>, groupId: string): GroupMeta {
  const all = loadMeta(env.settings);
  const have = all[groupId];
  if (have) return have;
  const m: GroupMeta = { keyHex: toHex(env.port.random(32)), onServer: false, seq: 0 };
  saveMeta(env.settings, { ...all, [groupId]: m });
  return m;
}

/** One row from the cloud, opened. `json` is null for a delete. */
export interface OpenRow {
  kind: RecKind;
  id: string;
  json: string | null;
  updatedAt: number;
}

/** A delete marker body: only the time, so the newest change still wins. */
const tombJson = (id: string, updatedAt: number): string => JSON.stringify({ id, deleted: true, updatedAt });

const updatedOf = (g: GroupData, kind: RecKind, id: string): number | undefined => {
  const k = recKey(kind, id);
  if (k in g.tombs) return g.tombs[k];
  const rec = kind === 'split_group' ? (g.group.id === id ? g.group : undefined) : kind === 'split_member' ? g.members[id] : kind === 'split_expense' ? g.expenses[id] : g.payments[id];
  return rec?.updatedAt;
};

/**
 * Writes rows from the cloud into a group. The newest change wins: a change made here and not yet sent stays
 * only when it is newer than the cloud's. Returns the new state and how many rows changed.
 */
export function applyRemote(s0: SplitState, groupId: string, rows: readonly OpenRow[]): { state: SplitState; changed: number } {
  const g0 = s0.groups[groupId];
  if (!g0 || !rows.length) return { state: s0, changed: 0 };
  const s = JSON.parse(JSON.stringify(s0)) as SplitState;
  const g = s.groups[groupId]!;
  let changed = 0;
  for (const r of rows) {
    const key = recKey(r.kind, r.id);
    const mine = updatedOf(g, r.kind, r.id);
    if (g.dirty[key] && mine !== undefined && mine > r.updatedAt) continue;
    delete g.dirty[key];
    if (r.json === null) {
      if (r.kind === 'split_group') continue; // a group is never deleted, only archived
      const had = r.kind === 'split_member' ? r.id in g.members : r.kind === 'split_expense' ? r.id in g.expenses : r.id in g.payments;
      if (r.kind === 'split_member') delete g.members[r.id];
      else if (r.kind === 'split_expense') delete g.expenses[r.id];
      else delete g.payments[r.id];
      g.tombs[key] = r.updatedAt;
      if (had) changed++;
      continue;
    }
    const rec = parseRecord(r.kind, r.id, groupId, r.json);
    if (!rec) continue;
    delete g.tombs[key];
    const before = updatedOf(g0, r.kind, r.id) !== undefined && recordJson(rec) === currentJson(g0, r.kind, r.id);
    if (r.kind === 'split_group') g.group = rec as GroupData['group'];
    else if (r.kind === 'split_member') g.members[r.id] = rec as GroupData['members'][string];
    else if (r.kind === 'split_expense') g.expenses[r.id] = rec as GroupData['expenses'][string];
    else g.payments[r.id] = rec as GroupData['payments'][string];
    if (!before) changed++;
  }
  return { state: s, changed };
}

function currentJson(g: GroupData, kind: RecKind, id: string): string | null {
  const rec = kind === 'split_group' ? g.group : kind === 'split_member' ? g.members[id] : kind === 'split_expense' ? g.expenses[id] : g.payments[id];
  return rec ? recordJson(rec) : null;
}

/** Rows changed on this phone and not yet in the cloud, as text, with their change time. */
export function pendingRows(g: GroupData): (OpenRow & { json: string; deleted: boolean })[] {
  const out: (OpenRow & { json: string; deleted: boolean })[] = [];
  for (const key of Object.keys(g.dirty)) {
    const at = key.indexOf(':');
    const kind = key.slice(0, at);
    const id = key.slice(at + 1);
    if (!isRecKind(kind)) continue;
    if (key in g.tombs) {
      out.push({ kind, id, json: tombJson(id, g.tombs[key]!), updatedAt: g.tombs[key]!, deleted: true });
      continue;
    }
    const json = currentJson(g, kind, id);
    if (json) out.push({ kind, id, json, updatedAt: updatedOf(g, kind, id)!, deleted: false });
  }
  // The group and its people first, so a friend's phone knows them before the bills.
  const order: Record<RecKind, number> = { split_group: 0, split_member: 1, split_expense: 2, split_payment: 3 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

/** Clears the "on this phone" mark for rows sent, unless they changed again while sending. */
export function markPushed(s0: SplitState, groupId: string, sent: readonly { kind: RecKind; id: string; updatedAt: number }[]): SplitState {
  const g0 = s0.groups[groupId];
  if (!g0 || !sent.length) return s0;
  const s = JSON.parse(JSON.stringify(s0)) as SplitState;
  const g = s.groups[groupId]!;
  for (const r of sent) if (updatedOf(g, r.kind, r.id) === r.updatedAt) delete g.dirty[recKey(r.kind, r.id)];
  return s;
}

/** Opens cloud rows with the group key. A row that does not open (wrong key, damaged) is skipped and counted. */
export async function openRows(env: Pick<SplitEnv, 'port'>, keyHex: string, rows: readonly RemoteRow[]): Promise<{ rows: OpenRow[]; bad: number }> {
  const out: OpenRow[] = [];
  let bad = 0;
  for (const r of rows) {
    if (!isRecKind(r.kind)) continue;
    let json: string;
    try {
      json = r.body ? await openText(env.port, keyHex, r.body) : '';
    } catch {
      bad++;
      continue;
    }
    let updatedAt = Number.MAX_SAFE_INTEGER;
    try {
      const o = JSON.parse(json || '{}') as { updatedAt?: unknown };
      if (typeof o.updatedAt === 'number') updatedAt = o.updatedAt;
    } catch {
      if (!r.deleted) {
        bad++;
        continue;
      }
    }
    out.push({ kind: r.kind, id: r.id, json: r.deleted ? null : json, updatedAt });
  }
  return { rows: out, bad };
}

const ctxFor = (env: SplitEnv, userId?: string): Pick<Ctx, 'newId' | 'local' | 'now' | 'myName'> & { userId?: string } => ({
  now: env.nowSeconds() * 1000,
  local: nowLocal(),
  newId: (p) => `${p}_${toHex(env.port.random(12))}`,
  myName: '',
  ...(userId ? { userId } : {}),
});

/** Syncs one group: puts it in the cloud if new, reads friends' changes, sends this phone's. */
async function syncGroup(env: SplitEnv, conn: Awaited<ReturnType<typeof connect>>['conn'], url: string, groupId: string): Promise<{ sent: number; received: number }> {
  const meta0 = loadMeta(env.settings)[groupId] ?? ensureMeta(env, groupId);
  if (meta0.url && meta0.url !== url) throw new SplitError('This group lives in another Tijori cloud.');
  const meta = { ...meta0, url };
  if (!meta.onServer) {
    await createSplitGroup(conn, groupId);
    meta.onServer = true;
  }
  const remote = await pullSplitRows(conn, groupId, meta.seq);
  const opened = await openRows(env, meta.keyHex, remote);
  if (opened.bad && opened.bad === remote.length) throw new SplitError('This phone cannot read this group. Join it again with a new link.');
  // Read fresh: the person may have changed something while the rows were on the way.
  const applied = applyRemote(loadSplit(env.settings), groupId, opened.rows);
  if (applied.changed) saveSplit(env.settings, applied.state);
  for (const r of remote) meta.seq = Math.max(meta.seq, r.seq);

  const g = loadSplit(env.settings).groups[groupId];
  const pending = g ? pendingRows(g) : [];
  if (pending.length) {
    const rows: PushRow[] = [];
    for (const r of pending) rows.push({ kind: r.kind, id: r.id, body: await sealText(env.port, meta.keyHex, r.json), deleted: r.deleted });
    await pushSplitRows(conn, groupId, rows);
    saveSplit(env.settings, markPushed(loadSplit(env.settings), groupId, pending));
  }
  saveMeta(env.settings, { ...loadMeta(env.settings), [groupId]: meta });
  return { sent: pending.length, received: applied.changed };
}

/** An empty group to pour the cloud's rows into. */
function addPlaceholder(env: SplitEnv, id: string, name: string): void {
  const s = loadSplit(env.settings);
  if (s.groups[id]) return;
  const group: GroupData = { group: { id, name, kind: 'group', currency: 'AED', simplify: true, createdAt: nowLocal(), updatedAt: 0 }, members: {}, expenses: {}, payments: {}, tombs: {}, dirty: {} };
  saveSplit(env.settings, { ...s, groups: { ...s.groups, [id]: group } });
}

/** Coming back to a group you were in, or opening it on another device: you are already known by your sign-in. */
function knowMe(env: SplitEnv, id: string, userId: string): void {
  const s = loadSplit(env.settings);
  const g = s.groups[id];
  const known = g && !g.me ? Object.values(g.members).find((m) => m.userId === userId && !m.removed) : undefined;
  if (!g || !known) return;
  g.me = known.id;
  saveSplit(env.settings, reconcileFriends(s, ctxFor(env, userId)));
}

let running: Promise<SplitSyncStatus | null> | null = null;

/** One sync round for every group. Null when this phone is not signed in to the cloud: groups then stay on this phone. */
export function syncSplits(env: SplitEnv, onlyGroup?: string): Promise<SplitSyncStatus | null> {
  if (running) return running;
  running = round(env, onlyGroup).finally(() => {
    running = null;
  });
  return running;
}

async function round(env: SplitEnv, onlyGroup?: string): Promise<SplitSyncStatus | null> {
  const config = cloudConfig(env.settings);
  if (!config || !cloudSession(env.settings)) return null;
  const at = nowLocal();
  const done = (st: SplitSyncStatus) => {
    writeJson(env.settings, SPLIT_STATUS_KEY, st);
    return st;
  };
  let conn;
  let userId: string;
  try {
    const c = await connect(env);
    conn = c.conn;
    userId = c.session.userId;
  } catch (e) {
    return done({ at, ok: false, sent: 0, received: 0, error: e instanceof Error ? e.message : String(e), ...(e instanceof CloudError && e.needsLogin ? { needsLogin: true } : {}) });
  }
  const ctx = ctxFor(env, userId);
  const cur = loadSplit(env.settings);
  const stamped = stampUserId(cur, { ...ctx, myName: '' });
  if (stamped !== cur) saveSplit(env.settings, stamped);

  let sent = 0;
  let received = 0;
  const groupErrors: Record<string, string> = {};
  let fresh: string[] = [];
  if (!onlyGroup) {
    try {
      const metas = loadMeta(env.settings);
      const here: Ring = {};
      for (const id of Object.keys(loadSplit(env.settings).groups)) if (metas[id]?.onServer) here[id] = metas[id].keyHex;
      const add = (await syncRing(env, conn, here)) ?? {};
      fresh = Object.keys(add);
      for (const [id, keyHex] of Object.entries(add)) {
        saveMeta(env.settings, { ...loadMeta(env.settings), [id]: { keyHex, onServer: true, seq: 0, url: config.url } });
        addPlaceholder(env, id, 'Group');
      }
    } catch {
      // The groups already here still sync. The keys are tried again next time.
    }
  }
  const ids = Object.keys(loadSplit(env.settings).groups).filter((id) => !onlyGroup || id === onlyGroup);
  for (const id of ids) {
    try {
      const r = await syncGroup(env, conn, config.url, id);
      sent += r.sent;
      received += r.received;
    } catch (e) {
      if (e instanceof CloudError && e.needsLogin) return done({ at, ok: false, sent, received, error: e.message, needsLogin: true });
      if (e instanceof CloudError && (e.status === 404 || e.status === 0)) return done({ at, ok: false, sent, received, error: e.message });
      if (e instanceof Error && /network|fetch/i.test(e.message) && !(e instanceof CloudError)) return done({ at, ok: false, sent, received, error: 'No internet. Changes stay on this phone for now.' });
      groupErrors[id] = e instanceof CloudError && e.status === 403 ? 'You are no longer in this group.' : e instanceof Error ? e.message : String(e);
    }
  }
  for (const id of fresh) knowMe(env, id, userId);
  if (received) {
    const s = loadSplit(env.settings);
    const r = reconcileFriends(s, ctx);
    if (r !== s) saveSplit(env.settings, r);
  }
  const errs = Object.keys(groupErrors).length;
  return done({ at, ok: errs === 0, sent, received, ...(errs ? { groupErrors, error: Object.values(groupErrors)[0]! } : {}) });
}

export type JoinResult =
  | { status: 'bad-link' }
  /** Sign in first. The link is kept: call continueJoin after sign-in. */
  | { status: 'needs-sign-in'; invite: SplitInvite }
  /** The group lives in a different cloud project than the one this phone uses. */
  | { status: 'other-cloud'; invite: SplitInvite }
  /** In. If `me` is unset, ask the person to pick their name from `claimable` (or join as new). `suggested` is the name the link was made for. */
  | { status: 'joined'; groupId: string; me?: string; claimable: { id: string; name: string }[]; suggested?: string };

/** Joins a group from a link or scanned code. */
export async function joinByLink(env: SplitEnv, text: string): Promise<JoinResult> {
  const invite = parseInviteLink(text);
  if (!invite) return { status: 'bad-link' };
  const config = cloudConfig(env.settings);
  if (!config) writeJson(env.settings, CONFIG_KEY, invite.config);
  else if (config.url !== invite.config.url) return { status: 'other-cloud', invite };
  if (!cloudSession(env.settings)) {
    writeJson(env.settings, SPLIT_PENDING_KEY, { link: text });
    return { status: 'needs-sign-in', invite };
  }
  const { conn, session } = await connect(env);
  const gid = await joinSplitGroup(conn, invite.token);
  if (gid !== invite.groupId) throw new SplitError('This link does not match its group. Ask for a new one.');
  const meta = loadMeta(env.settings);
  meta[gid] = { keyHex: invite.keyHex, onServer: true, seq: meta[gid]?.keyHex === invite.keyHex ? meta[gid]!.seq : 0, url: invite.config.url };
  saveMeta(env.settings, meta);
  addPlaceholder(env, gid, invite.groupName);
  env.settings.set(SPLIT_PENDING_KEY, '');
  touch(SPLIT_PENDING_KEY);
  const first = await syncSplits(env, gid);
  const problem = first?.groupErrors?.[gid];
  if (problem) throw new SplitError(problem);
  knowMe(env, gid, session.userId);
  const g = loadSplit(env.settings).groups[gid]!;
  const claimable = Object.values(g.members)
    .filter((m) => !m.userId && !m.removed)
    .map((m) => ({ id: m.id, name: m.name }));
  const suggested = invite.memberId && claimable.some((c) => c.id === invite.memberId) ? invite.memberId : undefined;
  return { status: 'joined', groupId: gid, ...(g.me ? { me: g.me } : {}), claimable, ...(suggested ? { suggested } : {}) };
}

/** After signing in: finishes a join that was waiting for it. Null when none was waiting. */
export async function continueJoin(env: SplitEnv): Promise<JoinResult | null> {
  const p = readJson<{ link?: string } | null>(env.settings, SPLIT_PENDING_KEY, null);
  if (!p?.link) return null;
  return joinByLink(env, p.link);
}

/** A join link for a group. Sends the group to the cloud first if needed. With `friendId`, the link is made for that friend's name. */
export async function makeInvite(env: SplitEnv, groupId: string, opts: { friendId?: string; groupName?: string; web?: string } = {}): Promise<{ app: string; web: string; message: string }> {
  const config = cloudConfig(env.settings);
  if (!config || !cloudSession(env.settings)) throw new SplitError('Sign in to the cloud to invite friends.');
  const s = loadSplit(env.settings);
  const g = s.groups[groupId];
  if (!g) throw new SplitError('This group is not on this phone.');
  const meta0 = loadMeta(env.settings)[groupId];
  if (!meta0?.onServer) await syncSplits(env, groupId);
  const meta = loadMeta(env.settings)[groupId];
  if (!meta?.onServer) throw new SplitError(readJson<SplitSyncStatus | null>(env.settings, SPLIT_STATUS_KEY, null)?.error ?? 'Could not reach the cloud. Try again.');
  const { conn } = await connect(env);
  const token = await createSplitInvite(conn, groupId);
  const memberId = opts.friendId ? memberForFriend(s, groupId, opts.friendId) : undefined;
  const name = opts.groupName ?? g.group.name;
  const link = buildInviteLink({ groupId, groupName: name, token, keyHex: meta.keyHex, config, ...(memberId ? { memberId } : {}) }, opts.web);
  const forName = opts.friendId ? s.friends[opts.friendId]?.name : undefined;
  return { ...link, message: inviteMessage(name, link.web, forName) };
}
