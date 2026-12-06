import { beforeEach, describe, expect, it } from 'vitest';
import { money, type Account, type CategoryRule } from '@tijori/core';
import { MemoryStore, processMessage, type CaptureContext } from '@tijori/capture';
import { SMS, aRawMessage, anAccount, anEntry } from '@tijori/test-kit';
import { openNodeDb } from './node';
import { clearStore, insertAccount, insertCategory, insertCategoryRule, seedStore, SqliteStore } from './store';

const freshStore = (): SqliteStore => new SqliteStore(openNodeDb());

describe('SqliteStore repositories', () => {
  it('round-trips an account, including its SMS senders array and optional last4', () => {
    const store = freshStore();
    const account: Account = { id: 'enbd', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Emirates NBD', last4: '4821', smsSenders: ['ENBD', 'EmiratesNBD'] };
    insertAccount(store.db, account);
    expect(store.accounts()).toEqual([account]);
  });

  it('round-trips an account with no last4 (a cash wallet)', () => {
    const store = freshStore();
    const cash: Account = { id: 'cash', profileId: 'me', currency: 'AED', kind: 'cash', institution: 'Cash wallet', smsSenders: [] };
    insertAccount(store.db, cash);
    expect(store.accounts()).toEqual([cash]);
  });

  it('round-trips a category rule, with and without a restricting account', () => {
    const store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd' }));
    insertCategory(store.db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    const rule: CategoryRule = { id: 'r1', categoryId: 'fuel', keywords: ['ENOC', 'EPPCO'], accountId: 'enbd' };
    insertCategoryRule(store.db, rule);
    expect(store.rules()).toEqual([rule]);
  });

  it('saves and returns raw messages in the order they were saved', () => {
    const store = freshStore();
    const a = aRawMessage({ id: 'm1', sender: 'ENBD', receivedAt: '2026-11-27T10:00' });
    const b = aRawMessage({ id: 'm2', sender: 'ENBD', receivedAt: '2026-11-27T10:05' });
    store.saveMessage(a);
    store.saveMessage(b);
    expect(store.recentMessages()).toEqual([a, b]);
  });

  it('saves and returns an entry, preserving signed amount, currency and optional fields', () => {
    const store = freshStore();
    const account: Account = anAccount({ id: 'enbd' });
    insertAccount(store.db, account);
    insertCategory(store.db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    const entry = anEntry({ id: 'e1', accountId: 'enbd', amount: -9_500, merchant: 'ENOC 1042', categoryId: 'fuel' });
    store.saveEntry(entry);
    expect(store.entries()).toEqual([entry]);
  });

  it('saves a candidate without throwing, keeps it out of entries, and lists it back', () => {
    const store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd' }));
    store.saveMessage(aRawMessage({ id: 'm1', sender: 'ENBD' }));
    const candidate = { id: 'c1', rawMessageId: 'm1', accountId: 'enbd', money: money(-9_500, 'AED'), occurredAt: '2026-11-27T10:00', suggestedCategoryId: undefined };
    store.saveCandidate(candidate);
    expect(store.entries()).toHaveLength(0);
    expect(store.candidates()).toEqual([candidate]);
  });

  it('removes a candidate by id once it has been confirmed', () => {
    const store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd' }));
    store.saveMessage(aRawMessage({ id: 'm1', sender: 'ENBD' }));
    store.saveCandidate({ id: 'c1', rawMessageId: 'm1', accountId: 'enbd', money: money(-9_500, 'AED'), occurredAt: '2026-11-27T10:00', suggestedCategoryId: undefined });
    store.removeCandidate('c1');
    expect(store.candidates()).toHaveLength(0);
  });

  it('deletes an entry by id', () => {
    const store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd' }));
    const entry = anEntry({ id: 'e1', accountId: 'enbd' });
    store.saveEntry(entry);
    store.deleteEntry('e1');
    expect(store.entries()).toHaveLength(0);
  });

  it('adds a rule at runtime through addRule, same as insertCategoryRule', () => {
    const store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd' }));
    insertCategory(store.db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    store.addRule({ id: 'r1', categoryId: 'fuel', keywords: ['ENOC'] });
    expect(store.rules()).toEqual([{ id: 'r1', categoryId: 'fuel', keywords: ['ENOC'] }]);
  });

  it('lists categories back in the shape they were inserted', () => {
    const store = freshStore();
    insertCategory(store.db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    insertCategory(store.db, { id: 'salary', name: 'Salary', kind: 'income' });
    expect(store.categories()).toEqual([
      { id: 'fuel', name: 'Fuel', kind: 'expense' },
      { id: 'salary', name: 'Salary', kind: 'income' },
    ]);
  });

  it('logs an event and can read it back as the same discriminated union value', () => {
    const store = freshStore();
    store.log({ type: 'skipped', reason: 'otp', messageId: 'm1' });
    expect(store.events()).toEqual([{ type: 'skipped', reason: 'otp', messageId: 'm1' }]);
  });
});

describe('SqliteStore against the capture pipeline', () => {
  let n = 0;
  const newId = (p: string) => `${p}_${++n}`;
  let store: SqliteStore;
  let ctx: CaptureContext;

  beforeEach(() => {
    n = 0;
    store = freshStore();
    insertAccount(store.db, anAccount({ id: 'enbd', last4: '4821', smsSenders: ['ENBD'] }));
    insertAccount(store.db, anAccount({ id: 'cash', kind: 'cash', institution: 'Cash wallet', smsSenders: [] }));
    store.saveEntry(anEntry({ id: 'open-enbd', accountId: 'enbd', kind: 'opening', amount: 936_000, occurredAt: '2026-11-01T00:00' }));
    ctx = { store, trackingOn: true, newId };
  });

  it('E2E-02 · a debit SMS becomes a candidate with amount, merchant and balance check, same as the in-memory store', () => {
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('candidate');
    expect(store.events()).toContainEqual(expect.objectContaining({ type: 'balance-check', check: { status: 'match', gap: money(0, 'AED') } }));
  });

  it('E2E-03 · an "Always use" rule saves straight to the category with no prompt', () => {
    insertCategory(store.db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    insertCategoryRule(store.db, { id: 'r1', categoryId: 'fuel', keywords: ['ENOC'] });
    expect(processMessage(aRawMessage({ sender: 'ENBD', body: SMS.enbdEnoc }), ctx)).toBe('saved');
    expect(store.entries().at(-1)).toMatchObject({ categoryId: 'fuel', kind: 'expense', source: 'sms' });
  });

  it('matches MemoryStore behaviour for the same scenario (duplicate SMS within the window)', () => {
    const memory = new MemoryStore([anAccount({ id: 'enbd', last4: '4821', smsSenders: ['ENBD'] })], [], []);
    const memCtx: CaptureContext = { store: memory, trackingOn: true, newId };
    const first = aRawMessage({ sender: 'ENBD', body: SMS.enbdCarrefour, receivedAt: '2026-11-27T13:42' });
    const again = aRawMessage({ sender: 'ENBD', body: SMS.enbdCarrefour, receivedAt: '2026-11-27T13:44' });

    processMessage(first, memCtx);
    const memResult = processMessage(again, memCtx);

    processMessage(first, ctx);
    const dbResult = processMessage(again, ctx);

    expect(dbResult).toBe(memResult);
  });
});

// Exercises clearStore/seedStore — the logic apps/mobile/lib/store-factory.native.ts uses to
// reset/reseed the on-device database (reset()/completeSetup() in app-state.tsx). expo-sqlite
// itself can't run under Node, so this stands in for it the same way the rest of this file does:
// openNodeDb gives the identical schema and migrations over better-sqlite3 instead.
describe('seedStore/clearStore', () => {
  it('replaces whatever a database holds with exactly the given seed', () => {
    const db = openNodeDb();
    insertAccount(db, anAccount({ id: 'stale' }));
    insertCategory(db, { id: 'stale-cat', name: 'Stale', kind: 'expense' });

    const enbd = anAccount({ id: 'enbd', last4: '4821', smsSenders: ['ENBD'] });
    const category = { id: 'fuel', name: 'Fuel', kind: 'expense' as const };
    const rule: CategoryRule = { id: 'r1', categoryId: 'fuel', keywords: ['ENOC'] };
    const entry = anEntry({ id: 'e1', accountId: 'enbd' });

    const store = seedStore(db, { accounts: [enbd], categories: [category], rules: [rule], entries: [entry] });

    expect(store.accounts()).toEqual([enbd]);
    expect(store.categories()).toEqual([category]);
    expect(store.rules()).toEqual([rule]);
    expect(store.entries()).toEqual([entry]);
  });

  it('leaves an empty database empty when seeded with nothing', () => {
    const db = openNodeDb();
    const store = seedStore(db, { accounts: [], categories: [], rules: [], entries: [] });
    expect(store.accounts()).toEqual([]);
    expect(store.categories()).toEqual([]);
    expect(store.rules()).toEqual([]);
    expect(store.entries()).toEqual([]);
  });

  it('clearStore empties every table without dropping the schema', () => {
    const db = openNodeDb();
    insertAccount(db, anAccount({ id: 'enbd' }));
    insertCategory(db, { id: 'fuel', name: 'Fuel', kind: 'expense' });
    clearStore(db);
    const store = new SqliteStore(db);
    expect(store.accounts()).toEqual([]);
    expect(store.categories()).toEqual([]);
    // Schema still present: inserting after clearStore doesn't throw "no such table".
    insertAccount(db, anAccount({ id: 'cash', kind: 'cash', institution: 'Cash wallet', smsSenders: [] }));
    expect(store.accounts()).toHaveLength(1);
  });
});

describe('editing accounts and categories that entries already use', () => {
  it('updates and archives an account with entries, and renames a used category', () => {
    const db = openNodeDb();
    const store = seedStore(db, {
      accounts: [anAccount({ id: 'enbd', institution: 'Emirates NBD', smsSenders: ['ENBD'] })],
      categories: [{ id: 'fuel', name: 'Fuel', kind: 'expense' }],
      rules: [],
      entries: [anEntry({ id: 'e1', accountId: 'enbd', categoryId: 'fuel' })],
    });
    store.saveAccount({ ...store.accounts()[0]!, institution: 'ENBD Salary', last4: '1234' });
    expect(store.accounts()[0]).toMatchObject({ institution: 'ENBD Salary', last4: '1234' });
    store.saveCategory({ id: 'fuel', name: 'Petrol', kind: 'expense' });
    expect(store.categories().find((c) => c.id === 'fuel')?.name).toBe('Petrol');
    store.removeAccount('enbd');
    expect(store.accounts()).toEqual([]);
    expect(store.entries().map((e) => e.id)).toEqual(['e1']);
  });
});
