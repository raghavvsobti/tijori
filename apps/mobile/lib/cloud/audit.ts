import type { Conn } from './api';
import { CloudError } from './auth';

/** One line of the family's audit log, as the database wrote it. */
export interface AuditRow {
  id: number;
  userId: string | null;
  actor: string;
  via: 'app' | 'web' | 'claude';
  action: string;
  targetKind: string;
  targetId: string;
  count: number;
  detail: string;
  at: string;
}

export const AUDIT_PAGE = 25;

const q = (s: string) => encodeURIComponent(s);

/**
 * One page of the log, newest first. Pages are cut by line number, not by counting from the top, so page 200
 * is as quick as page 1. Asks for one line more than a page: its presence says there is an older page.
 */
export async function auditPage(c: Conn, vaultId: string, opts: { before?: number; userId?: string; limit?: number } = {}): Promise<{ rows: AuditRow[]; more: boolean }> {
  const limit = opts.limit ?? AUDIT_PAGE;
  const parts = [`vault_id=eq.${q(vaultId)}`, 'select=id,user_id,actor,via,action,target_kind,target_id,count,detail,at', 'order=id.desc', `limit=${limit + 1}`];
  if (opts.before !== undefined) parts.push(`id=lt.${opts.before}`);
  if (opts.userId) parts.push(`user_id=eq.${q(opts.userId)}`);
  const res = await c.http(`${c.config.url}/rest/v1/audit_log?${parts.join('&')}`, { method: 'GET', headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}` } });
  // an older database has no such table yet
  if (res.status === 404) throw new CloudError('Run supabase/schema.sql again in the Supabase SQL editor. It adds the audit log.', 404);
  if (res.status === 401) throw new CloudError('Sign in again to see the log.', 401, true);
  if (!res.ok) throw new CloudError(`Cloud: HTTP ${res.status}`, res.status);
  const body = (await res.json()) as Record<string, unknown>[];
  const rows = (Array.isArray(body) ? body : []).map((r): AuditRow => ({
    id: Number(r.id),
    userId: typeof r.user_id === 'string' ? r.user_id : null,
    actor: String(r.actor ?? ''),
    via: r.via === 'web' || r.via === 'claude' ? r.via : 'app',
    action: String(r.action ?? ''),
    targetKind: String(r.target_kind ?? ''),
    targetId: String(r.target_id ?? ''),
    count: Number(r.count ?? 1),
    detail: String(r.detail ?? ''),
    at: String(r.at ?? ''),
  }));
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

/** Notes something only the app knows happened. Never stops the work it describes: a failure here is swallowed. */
export async function logEvent(c: Conn, vaultId: string, action: 'device.open' | 'device.signout' | 'claude.connect' | 'claude.read', detail = ''): Promise<void> {
  try {
    await c.http(`${c.config.url}/rest/v1/rpc/log_event`, {
      method: 'POST',
      headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_vault: vaultId, p_action: action, p_detail: detail.slice(0, 300) }),
    });
  } catch {
    /* the log is a record of the work, not a condition of it */
  }
}

const NOUN: Record<string, [string, string]> = {
  entry: ['an entry', 'entries'],
  account: ['an account', 'accounts'],
  category: ['a category', 'categories'],
  rule: ['a rule', 'rules'],
  setting: ['a setting', 'settings'],
};
const VERB: Record<string, string> = { add: 'added', change: 'changed', delete: 'deleted', restore: 'brought back' };

/** Plain names for the settings people recognise. The rest read as "a setting". */
const SETTING_NAMES: Record<string, string> = {
  budgets: 'budgets',
  bills: 'bills',
  invoices: 'invoices',
  invoiceProfile: 'invoice details',
  savingsGoals: 'goals',
  byaazLoans: 'Byaaz loans',
  insurancePolicies: 'insurance',
  people: 'Give & Take',
  deposits: 'deposits',
  sips: 'SIPs',
  holdings: 'holdings',
  properties: 'property',
  loans: 'loans',
  docs: 'documents',
  subscriptions: 'subscriptions',
};

/**
 * What a log line says, in words. `lookup` gives the name of a row this device still has ("Carrefour, AED 86.50"):
 * the server only knows which row changed, never what it says.
 */
export function auditText(r: AuditRow, lookup: (kind: string, id: string) => string | null = () => null): { what: string; detail: string } {
  const [group, verb] = r.action.split('.') as [string, string | undefined];
  if (group === 'bulk' && verb) {
    const noun = NOUN[r.targetKind]?.[r.count === 1 ? 0 : 1] ?? 'rows';
    return { what: `${VERB[verb] ?? verb} ${r.count === 1 ? noun : `${r.count.toLocaleString('en-US')} ${noun}`}`, detail: r.count > 20 ? 'One save, such as a first upload or an import' : '' };
  }
  if (NOUN[group] && verb) {
    if (group === 'setting') {
      const name = SETTING_NAMES[r.targetId];
      return { what: name ? `${verb === 'delete' ? 'cleared' : 'changed'} ${name}` : `${VERB[verb] ?? verb} a setting`, detail: name ? '' : r.targetId };
    }
    return { what: `${VERB[verb] ?? verb} ${NOUN[group]![0]}`, detail: lookup(group, r.targetId) ?? (verb === 'delete' ? '' : 'Not on this device') };
  }
  const fixed: Record<string, string> = {
    'vault.create': 'started this family Tijori',
    'vault.rename': 'renamed the family Tijori',
    'member.join': 'joined the family',
    'member.leave': 'left the family',
    'member.remove': 'removed someone',
    'member.role': 'changed someone’s role',
    'invite.create': 'made an invite',
    'passphrase.change': 'changed the passphrase',
    'device.open': 'opened Tijori on a device',
    'device.signout': 'signed out on a device',
    'claude.connect': 'connected a Claude session',
    'claude.read': 'read data through Claude',
  };
  return { what: fixed[r.action] ?? r.action, detail: r.action === 'member.join' || r.action === 'vault.create' ? `as ${r.detail}` : r.detail };
}

/** "14 Dec, 22:41" in the reader's own time zone. */
export function auditWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${names[d.getMonth()]}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}
