import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

/** Numbered SQL files in migrations/, applied in filename order. Each file's leading digits plus
 *  its name (minus extension) is its id, e.g. "0001_init.sql" -> "0001_init". */
const pendingMigrations = (): { id: string; sql: string }[] =>
  readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ id: f.replace(/\.sql$/, ''), sql: readFileSync(join(migrationsDir, f), 'utf8') }));

/** Applies every migration not yet recorded in schema_migrations, in order, inside one transaction
 *  per migration. Safe to call on every app start: already-applied migrations are skipped. */
export function migrate(db: InstanceType<typeof Database>): void {
  db.exec('create table if not exists schema_migrations (id text primary key, applied_at text not null default (strftime(\'%Y-%m-%dT%H:%M:%f\', \'now\')))');
  const applied = new Set((db.prepare('select id from schema_migrations').all() as { id: string }[]).map((r) => r.id));

  for (const m of pendingMigrations()) {
    if (applied.has(m.id)) continue;
    const run = db.transaction(() => {
      db.exec(m.sql);
      db.prepare('insert into schema_migrations (id) values (?)').run(m.id);
    });
    run();
  }
}
