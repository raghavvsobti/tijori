import type { AppStorage } from '@tijori/capture';
import type { Db } from './migrate';
import { getSetting, setSetting } from './settings';
import { seedStore, SqliteStore, type StoreSeed } from './store';

/** On-device persistence over an already-migrated database. Opening it never clears anything:
 *  what the last launch saved is what this launch sees. */
export function sqliteStorage(db: Db): AppStorage {
  let store: SqliteStore = new SqliteStore(db);
  return {
    get store() {
      return store;
    },
    settings: { get: (k) => getSetting(db, k), set: (k, v) => setSetting(db, k, v) },
    replace(seed: StoreSeed) {
      store = seedStore(db, seed);
      return store;
    },
  };
}
