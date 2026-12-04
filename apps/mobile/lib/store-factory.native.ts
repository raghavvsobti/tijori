import { openNativeDb } from '@tijori/db/native';
import { sqliteStorage } from '@tijori/db';
import type { AppStorage } from '@tijori/capture';

/** iOS/Android: persists through the on-device SQLite database. Opening it migrates the schema
 *  and keeps whatever the last launch saved. Called once per launch, from AppStateProvider. */
export function openStorage(): AppStorage {
  return sqliteStorage(openNativeDb());
}
