import { openNativeDb } from '@tijori/db/native';
import { seedStore } from '@tijori/db';
import type { CaptureStore } from '@tijori/capture';
import type { StoreSeed } from './store-factory';

export type { StoreSeed } from './store-factory';

/** iOS/Android: persists through SqliteStore, backed by the on-device SQLite database opened by
 *  @tijori/db/native (expo-sqlite + drizzle-orm/expo-sqlite, migrated the same way
 *  packages/db/src/node.ts wires up better-sqlite3 for Node). Metro substitutes this file for
 *  store-factory.ts when bundling for a native target, so this is the only place expo-sqlite is
 *  ever imported from the app. Every call (re)opens the same on-device database file and reseeds
 *  it from scratch, matching storeFromSeed's "replace the whole store" semantics that
 *  reset()/completeSetup() in app-state.tsx rely on. */
export function createStore(seed: StoreSeed): CaptureStore {
  const db = openNativeDb();
  return seedStore(db, seed);
}
