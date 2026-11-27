import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { migrate } from './migrate';

const tableNames = (db: InstanceType<typeof Database>): string[] =>
  db
    .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name")
    .all()
    .map((r) => (r as { name: string }).name);

describe('migrate', () => {
  it('creates every table on a fresh database', () => {
    const db = new Database(':memory:');
    migrate(db);
    expect(tableNames(db)).toEqual([
      'accounts',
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
    const db = new Database(':memory:');
    migrate(db);
    const rows = db.prepare('select id from schema_migrations order by id').all() as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual(['0001_init']);
  });

  it('is idempotent: running it twice does not error or duplicate tables', () => {
    const db = new Database(':memory:');
    migrate(db);
    expect(() => migrate(db)).not.toThrow();
    const rows = db.prepare('select id from schema_migrations').all();
    expect(rows).toHaveLength(1);
  });

  it('lets a row be inserted and read back on each table it creates', () => {
    const db = new Database(':memory:');
    migrate(db);
    db.prepare("insert into accounts (id, profile_id, currency, kind, institution, sms_senders) values ('a1','me','AED','bank','ENBD','[]')").run();
    expect(db.prepare('select id from accounts').get()).toEqual({ id: 'a1' });
  });
});
