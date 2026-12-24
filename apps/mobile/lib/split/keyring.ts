import { type Conn } from '../cloud/api';
import { linkedVault } from '../cloud/cloud';
import { openText, sealText } from '../cloud/vault-key';
import { readJson, writeJson } from '../persisted';
import type { SplitEnv } from './sync';

/**
 * Your own group keys, so your groups open on every device you sign in on.
 *
 * They sit in your own sign-in record, which only you can read, and are sealed with the family passphrase's key first.
 * So the server cannot open them, and your family cannot see them. Without a family Tijori there is no key to seal
 * with, and groups then open on a second device with an invite link, as before.
 */
export type Ring = Record<string, string>;

/** The groups that were in the ring when this device last looked. Tells "new on another device" from "left on this one". */
export const SPLIT_RING_KEY = 'splitRing';
const FIELD = 'tijori_split';
/** The sign-in record travels with every request, so it must stay small. */
const MAX_SEALED = 3000;

/** What to do, from three lists: the ring in the cloud, the groups here, and the ring as last seen here. */
export function mergeRing(cloud: Ring, here: Ring, seen: readonly string[]): { ring: Ring; add: string[]; changed: boolean } {
  const known = new Set(seen);
  const ring: Ring = {};
  const add: string[] = [];
  let changed = false;
  for (const [id, key] of Object.entries(cloud)) {
    if (here[id]) ring[id] = here[id];
    // In the ring before, and gone from this device now: it was left here, so it leaves the ring.
    else if (known.has(id)) changed = true;
    else {
      ring[id] = key;
      add.push(id);
    }
    if (here[id] && here[id] !== key) changed = true;
  }
  for (const [id, key] of Object.entries(here)) {
    // Known but no longer in the cloud's ring: it was left on another device. Keep it here, do not bring it back there.
    if (cloud[id] || known.has(id)) continue;
    ring[id] = key;
    changed = true;
  }
  return { ring, add, changed };
}

const clean = (x: unknown): Ring => (typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => typeof e[1] === 'string' && /^[0-9a-f]{64}$/.test(e[1]))) : {});

async function user(c: Conn, init?: { method: string; body: string }): Promise<Record<string, unknown>> {
  const res = await c.http(`${c.config.url}/auth/v1/user`, { ...init, headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (((await res.json()) as { user_metadata?: Record<string, unknown> }).user_metadata ?? {}) as Record<string, unknown>;
}

/** Swaps keys with your other devices. Gives back the groups that are new here. Null when there is nothing to seal with. */
export async function syncRing(env: SplitEnv, c: Conn, here: Ring): Promise<Ring | null> {
  const vault = linkedVault(env.settings);
  if (!vault) return null;
  const box = (await user(c))[FIELD] as { v?: unknown; s?: unknown } | undefined;
  // Sealed for another family's key: leave it alone, it is not ours to open or replace.
  if (box && box.v !== vault.id) return null;
  const cloud = box && typeof box.s === 'string' ? clean(JSON.parse(await openText(env.port, vault.keyHex, box.s))) : {};
  const { ring, add, changed } = mergeRing(cloud, here, readJson<string[]>(env.settings, SPLIT_RING_KEY, []));
  if (changed) {
    const sealed = await sealText(env.port, vault.keyHex, JSON.stringify(ring));
    if (sealed.length > MAX_SEALED) return null;
    await user(c, { method: 'PUT', body: JSON.stringify({ data: { [FIELD]: { v: vault.id, s: sealed } } }) });
  }
  const seen = new Set([...readJson<string[]>(env.settings, SPLIT_RING_KEY, []).filter((id) => here[id]), ...Object.keys(ring)]);
  writeJson(env.settings, SPLIT_RING_KEY, [...seen]);
  return Object.fromEntries(add.map((id) => [id, ring[id]!]));
}
