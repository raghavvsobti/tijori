import type { ProviderId } from './types';

/**
 * API keys on the phone: kept in the system's locked storage (Android Keystore, iOS Keychain).
 * They never go into settings, backups, the cloud or the repo.
 */
export const KEYS_LOCKED = true;

type Store = typeof import('expo-secure-store');
let store: Store | null | undefined;

/** Loaded on first use. An app installed before Khazanchi has no locked storage built in: it must not crash, only say so. */
function secure(): Store | null {
  if (store === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      store = require('expo-secure-store') as Store;
    } catch {
      store = null;
    }
  }
  return store;
}

const name = (p: ProviderId): string => `tijori.khazanchi.key.${p}`;

export async function getKey(p: ProviderId): Promise<string> {
  try {
    return (await secure()?.getItemAsync(name(p))) ?? '';
  } catch {
    return '';
  }
}

/** Saves a key. An empty value removes it. */
export async function setKey(p: ProviderId, value: string): Promise<void> {
  const s = secure();
  if (!s) throw new Error('Saving a key needs the newest app. Install the latest APK.');
  const v = value.trim();
  if (v) await s.setItemAsync(name(p), v);
  else await s.deleteItemAsync(name(p));
}
