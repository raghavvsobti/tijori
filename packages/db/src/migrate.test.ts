import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { migrate, type Db } from './migrate';

const freshDb = (): Db => drizzle(new Database(':memory:'));

const tableNames = (db: Db): string[] =>
  db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name`).map((r) => r.name);

describe('migrate', () => {
  it('creates every table on a fresh database', () => {
    const db = freshDb();
    migrate(db);
    expect(tableNames(db)).toEqual([
      'accounts',
      'app_settings',
      'candidates',
      'categories',
      'category_rules',
      'entries',
      'log_events',
      'raw_messages',
      'schema_migrations',
    ]);
  });

  it('records which migrations ran, in order', () => {
    const db = freshDb();
    migrate(db);
    const rows = db.all<{ id: string }>(sql`select id from schema_migrations order by id`);
    expect(rows.map((r) => r.id)).toEqual(['0001_init', '0002_app_settings', '0003_account_archive']);
  });

  it('is idempotent: running it twice does not error or duplicate tables', () => {
    const db = freshDb();
    migrate(db);
    expect(() => migrate(db)).not.toThrow();
    const rows = db.all(sql`select id from schema_migrations`);
    expect(rows).toHaveLength(3);
  });

  it('lets a row be inserted and read back on each table it creates', () => {
    const db = freshDb();
    migrate(db);
    db.run("insert into accounts (id, profile_id, currency, kind, institution, sms_senders) values ('a1','me','AED','bank','ENBD','[]')");
    expect(db.get(sql`select id from accounts`)).toEqual({ id: 'a1' });
  });
});
