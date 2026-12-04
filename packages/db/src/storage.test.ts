import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anAccount, anEntry } from '@tijori/test-kit';
import { openNodeDb } from './node';
import { sqliteStorage } from './storage';

const seed = { accounts: [anAccount({ id: 'cash', kind: 'cash', smsSenders: [] })], categories: [], rules: [], entries: [anEntry({ id: 'e1', accountId: 'cash' })] };

describe('sqliteStorage', () => {
  it('opening storage over an existing database keeps its data and settings', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tijori-')), 'app.db');
    const first = sqliteStorage(openNodeDb(file));
    first.replace(seed);
    first.settings.set('onboarded', '1');

    const second = sqliteStorage(openNodeDb(file));
    expect(second.store.accounts().map((a) => a.id)).toEqual(['cash']);
    expect(second.store.entries().map((e) => e.id)).toEqual(['e1']);
    expect(second.settings.get('onboarded')).toBe('1');
  });

  it('replace swaps the ledger, returns the new store, and keeps settings', () => {
    const storage = sqliteStorage(openNodeDb());
    storage.settings.set('signedIn', '1');
    const next = storage.replace(seed);
    expect(storage.store).toBe(next);
    expect(storage.store.entries()).toHaveLength(1);
    storage.replace({ ...seed, entries: [] });
    expect(storage.store.entries()).toHaveLength(0);
    expect(storage.settings.get('signedIn')).toBe('1');
  });
});
