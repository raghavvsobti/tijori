import { MemoryStore, type CaptureStore } from '@tijori/capture';
import type { Account, Category, CategoryRule, Entry } from '@tijori/core';

export interface StoreSeed {
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  entries: Entry[];
}

/** Web build, and every Node test (vitest aliases 'react-native' to 'react-native-web', so
 *  Platform.OS is 'web' there too): everything lives in memory, exactly as before #15 — there is
 *  no on-device SQLite to persist through on web. The native build gets its own implementation,
 *  store-factory.native.ts, backed by @tijori/db/native (expo-sqlite); Metro picks whichever file
 *  matches the platform it is bundling for, so this file is also the one plain Node module
 *  resolution (vitest, tsc) always sees when nothing rewrites the import. Keeping the native-only
 *  implementation in a `.native.ts` sibling, rather than branching at runtime on `Platform.OS`
 *  inside a single file, is what keeps expo-sqlite out of the web bundle entirely: a runtime
 *  `if (Platform.OS !== 'web')` guard would still leave the `import` statement for Metro to
 *  resolve and bundle for the web target. */
export function createStore(seed: StoreSeed): CaptureStore {
  return new MemoryStore(seed.accounts, seed.rules, seed.entries, seed.categories);
}
