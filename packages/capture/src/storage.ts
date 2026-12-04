import type { Account, Category, CategoryRule, Entry } from '@tijori/core';
import type { CaptureStore } from './pipeline';
import { MemoryStore } from './memory-store';

export interface StoreSeed {
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  entries: Entry[];
}

/** Small facts that must outlive a restart: signed in, finished setup, last SMS scan time. */
export interface Settings {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** Everything the app persists. Opened once per launch. `replace` swaps the ledger for a seed and
 *  leaves settings alone, so the caller decides which flags to change. */
export interface AppStorage {
  readonly store: CaptureStore;
  readonly settings: Settings;
  replace(seed: StoreSeed): CaptureStore;
}

const emptySeed: StoreSeed = { accounts: [], categories: [], rules: [], entries: [] };

const fromSeed = (s: StoreSeed): CaptureStore => new MemoryStore([...s.accounts], [...s.rules], [...s.entries], [...s.categories]);

/** Web and tests: lives in memory, gone on reload. */
export function memoryStorage(seed: StoreSeed = emptySeed): AppStorage {
  const values = new Map<string, string>();
  let store = fromSeed(seed);
  return {
    get store() {
      return store;
    },
    settings: { get: (k) => values.get(k) ?? null, set: (k, v) => void values.set(k, v) },
    replace(next) {
      store = fromSeed(next);
      return store;
    },
  };
}
