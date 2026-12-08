import { describe, expect, it } from 'vitest';
import { memoryStorage, type StoreSeed } from '@tijori/capture';
import type { Account, Entry } from '@tijori/core';
import { backupFileName, buildBackup, csvFileName, entriesCsv, parseBackup, restoreBackup, settingKeys, validateBackup, wipeAll, LAST_BACKUP_KEY } from './backup';

const acc = (id: string, currency: 'INR' | 'AED', institution: string, last4?: string): Account => ({ id, profileId: 'me', currency, kind: 'bank', institution, smsSenders: [], ...(last4 ? { last4 } : {}) });
const e = (id: string, accountId: string, minor: number, currency: 'INR' | 'AED', at: string, extra: Partial<Entry> = {}): Entry =>
  ({ id, accountId, kind: minor < 0 ? 'expense' : 'income', money: { minor, currency }, occurredAt: at, source: 'manual', ...extra }) as Entry;

const seed: StoreSeed = {
  accounts: [acc('hdfc', 'INR', 'HDFC', '1234'), acc('enbd', 'AED', 'ENBD')],
  categories: [{ id: 'fuel', name: 'Fuel', kind: 'expense' }],
  rules: [],
  entries: [e('1', 'hdfc', -150050, 'INR', '2026-12-02T10:30', { categoryId: 'fuel', merchant: 'HP, Andheri' }), e('2', 'enbd', 900000, 'AED', '2026-12-01T09:00', { note: '=cmd' }), e('3', 'hdfc', -5, 'INR', '2026-11-30T08:00')],
};

const storage = () => {
  const s = memoryStorage(seed);
  s.settings.set('budgets', JSON.stringify([{ categoryId: 'fuel', currency: 'INR', limitMinor: 100 }]));
  s.settings.set('lastScanAt', '2026-12-01T00:00:00Z');
  s.settings.set('onboarded', '1');
  s.settings.set('mystery', 'x');
  return s;
};

describe('backup', () => {
  it('lists known keys, plus any the storage can list, and never device-only ones', () => {
    const s = storage();
    const keys = settingKeys(s.settings, ['extra']);
    expect(keys).toContain('budgets');
    expect(keys).toContain('extra');
    expect(keys).not.toContain('onboarded');
    const listing = { ...s.settings, keys: () => ['mystery', 'askedNotify'] };
    expect(settingKeys(listing)).toContain('mystery');
    expect(settingKeys(listing)).not.toContain('askedNotify');
  });

  it('builds a backup of set values and the whole ledger', () => {
    const s = storage();
    const b = buildBackup(s.settings, s.store, '2026-12-07T10:15');
    expect(b.app).toBe('tijori');
    expect(b.settings).toEqual({ budgets: s.settings.get('budgets'), lastScanAt: '2026-12-01T00:00:00Z' });
    expect(b.ledger.entries).toHaveLength(3);
    expect(b.ledger.accounts.map((a) => a.id)).toEqual(['hdfc', 'enbd']);
    expect(backupFileName(b.createdAt)).toBe('tijori-backup-2026-12-07-10-15.json');
  });

  it('round-trips through JSON and restores into a fresh phone', () => {
    const from = storage();
    const text = JSON.stringify(buildBackup(from.settings, from.store, '2026-12-07T10:15'));
    const to = memoryStorage();
    to.settings.set('deposits', '[{"id":"old"}]');
    to.settings.set('askedNotify', '1');
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    restoreBackup(parsed.backup, { reset: (sd) => void to.replace(sd), settings: to.settings });
    expect(
      to.store
        .entries()
        .map((x) => x.id)
        .sort(),
    ).toEqual(['1', '2', '3']);
    expect(JSON.parse(to.settings.get('budgets')!)).toEqual([{ categoryId: 'fuel', currency: 'INR', limitMinor: 100 }]);
    expect(to.settings.get('lastScanAt')).toBe('2026-12-01T00:00:00Z');
    expect(to.settings.get('deposits')).toBe('');
    expect(to.settings.get('askedNotify')).toBe('1');
  });

  it('refuses files that are not whole Tijori backups', () => {
    expect(parseBackup('not json')).toEqual({ ok: false, error: 'This file is not a readable backup.' });
    expect(validateBackup({ app: 'other' }).ok).toBe(false);
    const good = buildBackup(storage().settings, storage().store, '2026-12-07T10:15');
    expect(validateBackup({ ...good, version: 99 })).toEqual({ ok: false, error: 'This backup is from a newer Tijori. Update the app first.' });
    expect(validateBackup({ ...good, settings: { a: 1 } }).ok).toBe(false);
    expect(validateBackup({ ...good, ledger: { ...good.ledger, entries: [{ id: 'x' }] } })).toEqual({ ok: false, error: 'An entry in the backup is damaged.' });
    expect(validateBackup({ ...good, ledger: { ...good.ledger, accounts: [{}] } }).ok).toBe(false);
    expect(validateBackup({ ...good, ledger: { ...good.ledger, categories: [1] } }).ok).toBe(false);
    expect(validateBackup({ ...good, ledger: { accounts: [], categories: [], entries: [] } }).ok).toBe(true);
    expect(validateBackup({ ...good, ledger: null }).ok).toBe(false);
  });

  it('wipes the ledger and settings and sends the next launch to setup', () => {
    const s = storage();
    s.settings.set(LAST_BACKUP_KEY, '2026-12-07T10:15');
    wipeAll({ reset: (sd) => void s.replace(sd), settings: s.settings });
    expect(s.store.entries()).toEqual([]);
    expect(s.store.accounts()).toEqual([]);
    expect(s.store.categories().length).toBeGreaterThan(0);
    expect(s.settings.get('budgets')).toBe('');
    expect(s.settings.get(LAST_BACKUP_KEY)).toBe('');
    expect(s.settings.get('onboarded')).toBe('0');
  });

  it('writes CSV per account or currency, oldest first, quoted and formula-safe', () => {
    const inr = entriesCsv(seed.entries, seed.accounts, seed.categories, { currency: 'INR' }).split('\n');
    expect(inr[0]).toBe('Date,Time,Account,Kind,Category,Merchant,Amount,Currency,Note,Source');
    expect(inr[1]).toBe('2026-11-30,08:00,HDFC 1234,expense,,,-0.05,INR,,manual');
    expect(inr[2]).toBe('2026-12-02,10:30,HDFC 1234,expense,Fuel,"HP, Andheri",-1500.50,INR,,manual');
    expect(inr).toHaveLength(4);
    const aed = entriesCsv(seed.entries, seed.accounts, seed.categories, { accountId: 'enbd' }).trim().split('\n');
    expect(aed[1]).toBe("2026-12-01,09:00,ENBD,income,,,9000.00,AED,'=cmd,manual");
    expect(entriesCsv([e('x', 'gone', 100, 'INR', '2026-12-01T00:00', { merchant: 'Say "hi"' })], [], [], {})).toContain('Unknown account,income,,"Say ""hi""",1.00');
    expect(csvFileName('HDFC ••1234', '2026-12-07T10:00')).toBe('tijori-hdfc-1234-2026-12-07.csv');
  });
});
