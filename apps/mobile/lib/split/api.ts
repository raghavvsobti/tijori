import { CloudError } from '../cloud/auth';
import { PULL_PAGE, PUSH_PAGE, call, type Conn, type PushRow, type RemoteRow } from '../cloud/api';

/** Server calls for SplitMoney groups. The server keeps who is in which group and sealed rows. It never sees a name or an amount. */

const q = encodeURIComponent;

/** An older database has none of the split tables yet: say what to do. */
function schemaHint(e: unknown): never {
  if (e instanceof CloudError && e.status === 404) throw new CloudError('Run supabase/schema.sql again in the Supabase SQL editor. It adds SplitMoney.', 404);
  throw e;
}

/** Puts a group made on this phone in the cloud, with you as its first member. Safe to call again. */
export async function createSplitGroup(c: Conn, groupId: string): Promise<void> {
  try {
    await call(c, 'rpc/create_split_group', { method: 'POST', body: { p_id: groupId } });
  } catch (e) {
    schemaHint(e);
  }
}

/** A join link token for a group. Any member may make one. Good for 30 days and for many people. */
export async function createSplitInvite(c: Conn, groupId: string): Promise<string> {
  try {
    return String(await call(c, 'rpc/create_split_invite', { method: 'POST', body: { p_group: groupId } }));
  } catch (e) {
    return schemaHint(e);
  }
}

/** Joins a group with a link token. Returns the group id. */
export async function joinSplitGroup(c: Conn, token: string): Promise<string> {
  try {
    return String(await call(c, 'rpc/join_split_group', { method: 'POST', body: { p_token: token } }));
  } catch (e) {
    return schemaHint(e);
  }
}

/** Leaves a group in the cloud. Your rows stay for the others. */
export async function leaveSplitGroup(c: Conn, groupId: string, userId: string): Promise<void> {
  await call(c, `split_members?group_id=eq.${q(groupId)}&user_id=eq.${q(userId)}`, { method: 'DELETE' });
}

/** Every row of a group changed after `afterSeq`, oldest first. */
export async function pullSplitRows(c: Conn, groupId: string, afterSeq: number): Promise<RemoteRow[]> {
  const out: RemoteRow[] = [];
  let after = afterSeq;
  for (;;) {
    let page: RemoteRow[];
    try {
      page = ((await call(c, `split_records?group_id=eq.${q(groupId)}&seq=gt.${after}&order=seq.asc&limit=${PULL_PAGE}&select=kind,id,body,deleted,seq`)) ?? []) as RemoteRow[];
    } catch (e) {
      return schemaHint(e);
    }
    for (const r of page) out.push({ kind: r.kind, id: r.id, body: r.body ?? '', deleted: r.deleted === true, seq: Number(r.seq) });
    if (page.length < PULL_PAGE) return out;
    after = Number(page[page.length - 1]!.seq);
  }
}

/** Saves sealed rows of a group, in chunks. */
export async function pushSplitRows(c: Conn, groupId: string, rows: readonly PushRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += PUSH_PAGE) {
    const chunk = rows.slice(i, i + PUSH_PAGE).map((r) => ({ group_id: groupId, kind: r.kind, id: r.id, body: r.body, deleted: r.deleted }));
    await call(c, 'split_records?on_conflict=group_id,kind,id', { method: 'POST', body: chunk, prefer: 'resolution=merge-duplicates,return=minimal' });
  }
}
