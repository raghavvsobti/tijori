import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate, type Db } from './migrate';

/** Opens (or creates) a SQLite file on disk, or an in-memory database when path is ':memory:',
 *  runs every pending migration, and returns the drizzle instance ready for `new SqliteStore(db)`.
 *  Node only: scripts and tests. The Expo app opens its own connection with expo-sqlite instead
 *  (same schema and migrations, different driver), see the ADR for why the store takes a drizzle
 *  instance rather than a raw driver handle. */
export function openNodeDb(path = ':memory:'): Db {
  const db = drizzle(new Database(path));
  migrate(db);
  return db;
}
