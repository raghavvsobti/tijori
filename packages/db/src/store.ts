import { asc, eq } from 'drizzle-orm';
import { money, type Account, type Category, type CategoryRule, type Entry, type RawMessage } from '@tijori/core';
import type { Candidate, CaptureStore, LogEvent } from '@tijori/capture';
import type { Db } from './migrate';
import { accounts, candidates, categories, categoryRules, entries, logEvents, rawMessages } from './schema';

const parseJsonArray = (s: string): string[] => JSON.parse(s) as string[];

/** Drops a key entirely when its value is null/undefined, instead of keeping `key: undefined`, so
 *  callers get back exactly what they would have constructed by hand (matters for exactOptionalPropertyTypes
 *  and for equality checks in tests). The input type allows null/undefined on every field; the return
 *  type is the stricter shape those fields are declared as once nullish ones are gone. */
function withoutNullish<T extends object>(o: { [K in keyof T]: T[K] | null | undefined }): T {
  const out = {} as T;
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

const rowToAccount = (r: typeof accounts.$inferSelect): Account =>
  withoutNullish({
    id: r.id,
    profileId: r.profileId,
    currency: r.currency as Account['currency'],
    kind: r.kind as Account['kind'],
    institution: r.institution,
    last4: r.last4 ?? undefined,
    smsSenders: parseJsonArray(r.smsSenders),
  });

const rowToRule = (r: typeof categoryRules.$inferSelect): CategoryRule =>
  withoutNullish({ id: r.id, categoryId: r.categoryId, keywords: parseJsonArray(r.keywords), accountId: r.accountId ?? undefined });

const rowToMessage = (r: typeof rawMessages.$inferSelect): RawMessage => ({ id: r.id, sender: r.sender, body: r.body, receivedAt: r.receivedAt });

const rowToCategory = (r: typeof categories.$inferSelect): Category => ({ id: r.id, name: r.name, kind: r.kind as Category['kind'] });

const rowToCandidate = (r: typeof candidates.$inferSelect): Candidate =>
  withoutNullish({
    id: r.id,
    rawMessageId: r.rawMessageId,
    accountId: r.accountId,
    money: money(r.amountMinor, r.currency as Entry['money']['currency']),
    merchant: r.merchant ?? undefined,
    occurredAt: r.occurredAt,
    suggestedCategoryId: r.suggestedCategoryId ?? undefined,
  });

const rowToEntry = (r: typeof entries.$inferSelect): Entry =>
  withoutNullish({
    id: r.id,
    accountId: r.accountId,
    kind: r.kind as Entry['kind'],
    money: money(r.amountMinor, r.currency as Entry['money']['currency']),
    occurredAt: r.occurredAt,
    merchant: r.merchant ?? undefined,
    categoryId: r.categoryId ?? undefined,
    source: r.source as Entry['source'],
    transferId: r.transferId ?? undefined,
    rawMessageId: r.rawMessageId ?? undefined,
    note: r.note ?? undefined,
  });

/** Implements CaptureStore over an already-migrated drizzle SQLite database, plus a handful of
 *  extra methods (events, db) used to seed data and assert on log output in tests. Takes the
 *  drizzle instance directly rather than a raw driver handle, so the same class works whether the
 *  caller built it with `drizzle-orm/better-sqlite3` (Node) or `drizzle-orm/expo-sqlite` (device). */
export class SqliteStore implements CaptureStore {
  constructor(readonly db: Db) {}

  accounts = (): Account[] => this.db.select().from(accounts).where(eq(accounts.archived, 0)).all().map(rowToAccount);
  /** Upsert, never delete-and-insert: entries reference the account, so deleting it would fail. */
  saveAccount = (a: Account): void => {
    const values = { profileId: a.profileId, currency: a.currency, kind: a.kind, institution: a.institution, last4: a.last4 ?? null, smsSenders: JSON.stringify(a.smsSenders), archived: 0 };
    this.db.insert(accounts).values({ id: a.id, ...values }).onConflictDoUpdate({ target: accounts.id, set: values }).run();
  };
  saveCategory = (c: Category): void => {
    this.db.insert(categories).values({ id: c.id, name: c.name, kind: c.kind }).onConflictDoUpdate({ target: categories.id, set: { name: c.name, kind: c.kind } }).run();
  };
  /** Archives rather than deletes: its past entries keep pointing at it and stay in history. */
  removeAccount = (id: string): void => void this.db.update(accounts).set({ archived: 1 }).where(eq(accounts.id, id)).run();

  categories = (): Category[] => this.db.select().from(categories).all().map(rowToCategory);

  entries = (): Entry[] => this.db.select().from(entries).orderBy(asc(entries.occurredAt)).all().map(rowToEntry);

  rules = (): CategoryRule[] => this.db.select().from(categoryRules).all().map(rowToRule);

  recentMessages = (): RawMessage[] => this.db.select().from(rawMessages).orderBy(asc(rawMessages.receivedAt)).all().map(rowToMessage);

  candidates = (): Candidate[] => this.db.select().from(candidates).orderBy(asc(candidates.occurredAt)).all().map(rowToCandidate);

  saveMessage = (m: RawMessage): void => {
    this.db.insert(rawMessages).values({ id: m.id, sender: m.sender, body: m.body, receivedAt: m.receivedAt }).run();
  };

  saveEntry = (e: Entry): void => {
    this.db
      .insert(entries)
      .values({
        id: e.id,
        accountId: e.accountId,
        kind: e.kind,
        amountMinor: e.money.minor,
        currency: e.money.currency,
        occurredAt: e.occurredAt,
        merchant: e.merchant ?? null,
        categoryId: e.categoryId ?? null,
        source: e.source,
        transferId: e.transferId ?? null,
        rawMessageId: e.rawMessageId ?? null,
        note: e.note ?? null,
      })
      .run();
  };

  deleteEntry = (id: string): void => {
    this.db.delete(entries).where(eq(entries.id, id)).run();
  };

  saveCandidate = (c: Candidate): void => {
    this.db
      .insert(candidates)
      .values({
        id: c.id,
        rawMessageId: c.rawMessageId,
        accountId: c.accountId,
        amountMinor: c.money.minor,
        currency: c.money.currency,
        merchant: c.merchant ?? null,
        occurredAt: c.occurredAt,
        suggestedCategoryId: c.suggestedCategoryId ?? null,
      })
      .run();
  };

  removeCandidate = (id: string): void => {
    this.db.delete(candidates).where(eq(candidates.id, id)).run();
  };

  addRule = (r: CategoryRule): void => insertCategoryRule(this.db, r);

  log = (e: LogEvent): void => {
    this.db.insert(logEvents).values({ recordedAt: new Date().toISOString(), payload: JSON.stringify(e) }).run();
  };

  /** Not part of CaptureStore: lets tests assert on exactly which events were logged, in order. */
  events = (): LogEvent[] => this.db.select().from(logEvents).orderBy(asc(logEvents.id)).all().map((r) => JSON.parse(r.payload) as LogEvent);
}

export function insertAccount(db: Db, a: Account): void {
  db.insert(accounts)
    .values({ id: a.id, profileId: a.profileId, currency: a.currency, kind: a.kind, institution: a.institution, last4: a.last4 ?? null, smsSenders: JSON.stringify(a.smsSenders) })
    .run();
}

export function insertCategory(db: Db, c: Category): void {
  db.insert(categories).values({ id: c.id, name: c.name, kind: c.kind }).run();
}

export function insertCategoryRule(db: Db, r: CategoryRule): void {
  db.insert(categoryRules)
    .values({ id: r.id, categoryId: r.categoryId, keywords: JSON.stringify(r.keywords), accountId: r.accountId ?? null })
    .run();
}

/** Deletes every row from every table, leaving the schema (and schema_migrations) in place. */
export function clearStore(db: Db): void {
  for (const table of [logEvents, candidates, entries, categoryRules, rawMessages, categories, accounts]) db.delete(table).run();
}

export interface StoreSeed {
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  entries: Entry[];
}

/** Replaces whatever the database holds with exactly `seed` and returns a store over it: the
 *  SQLite-backed equivalent of `new MemoryStore(seed.accounts, seed.rules, seed.entries,
 *  seed.categories)` (apps/mobile/lib/app-state.tsx), used by the native app's reset() and
 *  completeSetup() the same way those construct a fresh MemoryStore on web. */
export function seedStore(db: Db, seed: StoreSeed): SqliteStore {
  clearStore(db);
  for (const a of seed.accounts) insertAccount(db, a);
  for (const c of seed.categories) insertCategory(db, c);
  for (const r of seed.rules) insertCategoryRule(db, r);
  const store = new SqliteStore(db);
  for (const e of seed.entries) store.saveEntry(e);
  return store;
}
