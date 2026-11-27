import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

/** Any synchronous drizzle SQLite database: better-sqlite3 in Node (tests, scripts), expo-sqlite on
 *  a device. Both implement this same surface, so one migration runner and one set of repositories
 *  (store.ts) work unchanged on either. */
export type Db = BaseSQLiteDatabase<'sync', unknown>;

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

/** Numbered SQL files in migrations/, applied in filename order, each split into individual
 *  statements: a driver's `run` executes one statement at a time, unlike better-sqlite3's own
 *  `exec`, so splitting here is what keeps a single migration file portable across drivers. */
const pendingMigrations = (): { id: string; statements: string[] }[] =>
  readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({
      id: f.replace(/\.sql$/, ''),
      statements: readFileSync(join(migrationsDir, f), 'utf8')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
    }));

/** Applies every migration not yet recorded in schema_migrations, in order, inside one transaction
 *  per migration. Safe to call on every app start: already-applied migrations are skipped. */
export function migrate(db: Db): void {
  db.run("create table if not exists schema_migrations (id text primary key, applied_at text not null default (strftime('%Y-%m-%dT%H:%M:%f', 'now')))");
  const applied = new Set(db.all<{ id: string }>(sql`select id from schema_migrations`).map((r) => r.id));

  for (const m of pendingMigrations()) {
    if (applied.has(m.id)) continue;
    db.transaction((tx) => {
      for (const statement of m.statements) tx.run(statement);
      tx.run(sql`insert into schema_migrations (id) values (${m.id})`);
    });
  }
}
