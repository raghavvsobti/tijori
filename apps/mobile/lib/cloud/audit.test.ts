import { describe, expect, it } from 'vitest';
import { auditPage, auditText, logEvent, type AuditRow } from './audit';
import type { Conn } from './api';

const row = (over: Partial<AuditRow>): AuditRow => ({ id: 1, userId: 'u1', actor: 'Raghav', via: 'app', action: 'entry.add', targetKind: 'entry', targetId: 'e1', count: 1, detail: '', at: '2026-12-14T18:41:00Z', ...over });

describe('what a log line says', () => {
  it('names the row when this device still has it', () => {
    expect(auditText(row({}), () => 'Carrefour, AED 86.50')).toEqual({ what: 'added an entry', detail: 'Carrefour, AED 86.50' });
    expect(auditText(row({ action: 'entry.delete' }))).toEqual({ what: 'deleted an entry', detail: '' });
    expect(auditText(row({ action: 'account.change', targetKind: 'account' })).detail).toBe('Not on this device');
    expect(auditText(row({ action: 'entry.restore' }), () => 'x').what).toBe('brought back an entry');
  });
  it('says which setting in plain words', () => {
    expect(auditText(row({ action: 'setting.change', targetKind: 'setting', targetId: 'budgets' }))).toEqual({ what: 'changed budgets', detail: '' });
    expect(auditText(row({ action: 'setting.add', targetKind: 'setting', targetId: 'invoices' })).what).toBe('changed invoices');
    expect(auditText(row({ action: 'setting.change', targetKind: 'setting', targetId: 'homeView' }))).toEqual({ what: 'changed a setting', detail: 'homeView' });
  });
  it('sums up a large save', () => {
    expect(auditText(row({ action: 'bulk.add', count: 5210 })).what).toBe('added 5,210 entries');
    expect(auditText(row({ action: 'bulk.delete', targetKind: 'account', count: 30 })).what).toBe('deleted 30 accounts');
  });
  it('covers family and device lines, and passes an unknown one through', () => {
    expect(auditText(row({ action: 'member.join', detail: 'member' }))).toEqual({ what: 'joined the family', detail: 'as member' });
    expect(auditText(row({ action: 'passphrase.change' })).what).toBe('changed the passphrase');
    expect(auditText(row({ action: 'claude.read', detail: 'list_entries' }))).toEqual({ what: 'read data through Claude', detail: 'list_entries' });
    expect(auditText(row({ action: 'future.thing' })).what).toBe('future.thing');
  });
});

describe('pages of the log', () => {
  const raw = (id: number) => ({ id, user_id: 'u1', actor: 'R', via: 'claude', action: 'entry.add', target_kind: 'entry', target_id: `e${id}`, count: 1, detail: '', at: 'x' });
  const conn = (answer: unknown, status = 200, seen: string[] = []): Conn => ({
    config: { url: 'https://p.supabase.co', anonKey: 'k' },
    token: 't',
    http: async (url) => {
      seen.push(url);
      return { ok: status < 400, status, json: async () => answer, text: async () => '' };
    },
  });
  it('asks for one more than a page, newest first, and says if there is an older page', async () => {
    const seen: string[] = [];
    const out = await auditPage(conn([5, 4, 3].map(raw), 200, seen), 'v1', { limit: 2 });
    expect(out.rows.map((r) => r.id)).toEqual([5, 4]);
    expect(out.more).toBe(true);
    expect(out.rows[0]!.via).toBe('claude');
    expect(seen[0]).toContain('order=id.desc');
    expect(seen[0]).toContain('limit=3');
    expect(seen[0]).not.toContain('id=lt');
  });
  it('cuts the next page by line number and can show one person', async () => {
    const seen: string[] = [];
    const out = await auditPage(conn([raw(3)], 200, seen), 'v1', { limit: 2, before: 4, userId: 'u 1' });
    expect(out.more).toBe(false);
    expect(seen[0]).toContain('id=lt.4');
    expect(seen[0]).toContain('user_id=eq.u%201');
  });
  it('tells an old database to run the schema again', async () => {
    await expect(auditPage(conn({}, 404), 'v1')).rejects.toThrow('schema.sql');
  });
  it('a log line that cannot be written never throws', async () => {
    const broken: Conn = { config: { url: 'https://p.supabase.co', anonKey: 'k' }, token: 't', http: async () => Promise.reject(new Error('offline')) };
    await expect(logEvent(broken, 'v1', 'device.open', 'Pixel')).resolves.toBeUndefined();
  });
});
