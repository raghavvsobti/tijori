import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate, type Db } from './migrate';

/** Opens (or creates) the on-device SQLite database by name, runs every pending migration, and
 *  returns the drizzle instance ready for `new SqliteStore(db)` or `seedStore(db, seed)`. The
 *  device-side sibling of `openNodeDb` in ./node: same schema, same migrations, `drizzle-orm/
 *  expo-sqlite` over `drizzle-orm/better-sqlite3`. Native (iOS/Android) only — not re-exported
 *  from the barrel (./index.ts): it pulls in expo-sqlite, which must never reach a Node test
 *  runner or Metro's web bundle. Imported only from apps/mobile/lib/store-factory.native.ts,
 *  which Metro picks for native builds in place of store-factory.ts (the web/Node fallback). */
export function openNativeDb(name = 'tijori.db'): Db {
  const db = drizzle(openDatabaseSync(name));
  migrate(db);
  return db;
}
