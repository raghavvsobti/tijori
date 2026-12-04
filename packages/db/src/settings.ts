import { eq } from 'drizzle-orm';
import { appSettings } from './schema';
import type { Db } from './migrate';

/** Small key/value facts that must survive an app restart: signed in, finished setup, when the
 *  SMS inbox was last scanned. Lives in the same database as the ledger. */
export function getSetting(db: Db, key: string): string | null {
  return db.select().from(appSettings).where(eq(appSettings.key, key)).get()?.value ?? null;
}

export function setSetting(db: Db, key: string, value: string): void {
  db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } }).run();
}
