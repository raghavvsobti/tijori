import type { ProviderId } from './types';

/**
 * API keys on the web: kept in this browser only. A browser has no locked box like a phone does,
 * so the settings screen says so. The phone build uses keys.native.ts instead.
 */
export const KEYS_LOCKED = false;

const name = (p: ProviderId): string => `tijori.khazanchi.key.${p}`;
const box = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};
// Tests and browsers with storage turned off still work for one visit.
const memory = new Map<string, string>();

export async function getKey(p: ProviderId): Promise<string> {
  return box()?.getItem(name(p)) ?? memory.get(name(p)) ?? '';
}

/** Saves a key. An empty value removes it. */
export async function setKey(p: ProviderId, value: string): Promise<void> {
  const v = value.trim();
  const b = box();
  if (v) {
    memory.set(name(p), v);
    b?.setItem(name(p), v);
  } else {
    memory.delete(name(p));
    b?.removeItem(name(p));
  }
}
