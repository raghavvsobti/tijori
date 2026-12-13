import type { PushRow, RemoteRow } from './api';

export const KINDS = ['account', 'category', 'rule', 'entry', 'setting'] as const;
export type Kind = (typeof KINDS)[number];
const isKind = (k: string): k is Kind => (KINDS as readonly string[]).includes(k);

/** One thing this phone holds, as text. Ledger rows are canonical JSON, a setting is its stored value. */
export interface LocalRec {
  kind: Kind;
  id: string;
  json: string;
}

/** What this phone remembers between syncs: how far it has read, and a fingerprint of every row as last agreed with the server. */
export interface SyncState {
  seq: number;
  hashes: Record<string, string>;
}
export const freshState = (): SyncState => ({ seq: 0, hashes: {} });

export interface SyncOutcome {
  state: SyncState;
  /** Changes from other phones to write here. */
  upserts: LocalRec[];
  removes: { kind: Kind; id: string }[];
  pushed: number;
  /** Local changes held back because this person may only read. */
  heldBack: number;
}

/** Thrown before anything is sent when this phone is about to delete a large share of the family's rows. */
export class MassDelete extends Error {
  constructor(readonly count: number) {
    super(`This phone no longer has ${count} items the family has. Syncing would delete them for everyone.`);
  }
}

export class WrongKey extends Error {
  constructor() {
    super('This phone cannot read the family data. Unlink and open the Tijori again with the passphrase.');
  }
}

const keyOf = (kind: string, id: string): string => `${kind}:${id}`;

/** A small fast fingerprint (cyrb53) plus the length. Only tells "changed or not", never guards anything. */
export function fingerprint(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}.${s.length.toString(36)}`;
}

/** JSON with keys in a fixed order and empty fields dropped, so two phones write the same row the same way. */
export function canon(value: unknown): string {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v === 'object' && v !== null) {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined && x !== null) out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(walk(value));
}

export interface SyncDeps {
  local: readonly LocalRec[];
  state: SyncState;
  canWrite: boolean;
  pull: (afterSeq: number) => Promise<RemoteRow[]>;
  push: (rows: PushRow[]) => Promise<void>;
  seal: (plain: string) => Promise<string>;
  open: (sealed: string) => Promise<string>;
  /** Set after the person confirms a large delete. */
  allowMassDelete?: boolean;
  /** Only these kinds are ever sent from this phone. Rows of other kinds still arrive, and are never sent back or deleted. All kinds when left out. */
  pushKinds?: readonly Kind[];
}

/** Deletes above this count and above half of everything known stop and ask first. */
export const MASS_DELETE_MIN = 20;

/**
 * One round: read what other phones changed, then send what this phone changed.
 * When both changed the same row, the server's copy wins and this phone takes it.
 * Nothing is written here. The caller applies `upserts` and `removes`, then keeps `state`.
 */
export async function runSync(d: SyncDeps): Promise<SyncOutcome> {
  const remote = await d.pull(d.state.seq);
  const local = new Map(d.local.map((r) => [keyOf(r.kind, r.id), r]));
  const hashes = { ...d.state.hashes };
  let seq = d.state.seq;

  // The last word on each row is all that matters.
  const latest = new Map<string, RemoteRow>();
  for (const r of remote) {
    seq = Math.max(seq, r.seq);
    if (isKind(r.kind)) latest.set(keyOf(r.kind, r.id), r);
  }

  const upserts: LocalRec[] = [];
  const removes: { kind: Kind; id: string }[] = [];
  for (const [key, r] of latest) {
    const kind = r.kind as Kind;
    if (r.deleted) {
      // Already known as gone (often this phone's own delete coming back): a row made here since then stays.
      if (!(key in hashes)) continue;
      if (local.has(key)) removes.push({ kind, id: r.id });
      local.delete(key);
      delete hashes[key];
      continue;
    }
    let json: string;
    try {
      json = await d.open(r.body);
    } catch {
      throw new WrongKey();
    }
    // Already agreed on (often this phone's own save coming back): whatever changed here since then is still to send.
    if (hashes[key] === fingerprint(json)) continue;
    if (local.get(key)?.json !== json) upserts.push({ kind, id: r.id, json });
    local.set(key, { kind, id: r.id, json });
    hashes[key] = fingerprint(json);
  }

  const pushable = (key: string): boolean => !d.pushKinds || d.pushKinds.includes(key.slice(0, key.indexOf(':')) as Kind);
  const changed = [...local.entries()].filter(([key, r]) => pushable(key) && hashes[key] !== fingerprint(r.json));
  const gone = Object.keys(hashes).filter((key) => pushable(key) && !local.has(key));
  if (!d.canWrite) return { state: { seq, hashes }, upserts, removes, pushed: 0, heldBack: changed.length + gone.length };

  const known = Object.keys(hashes).length;
  if (!d.allowMassDelete && gone.length >= MASS_DELETE_MIN && gone.length * 2 > known) throw new MassDelete(gone.length);

  const rows: PushRow[] = [];
  for (const [, r] of changed) rows.push({ kind: r.kind, id: r.id, body: await d.seal(r.json), deleted: false });
  for (const key of gone) {
    const at = key.indexOf(':');
    rows.push({ kind: key.slice(0, at), id: key.slice(at + 1), body: '', deleted: true });
  }
  if (rows.length) await d.push(rows);
  for (const [key, r] of changed) hashes[key] = fingerprint(r.json);
  for (const key of gone) delete hashes[key];
  return { state: { seq, hashes }, upserts, removes, pushed: rows.length, heldBack: 0 };
}
