import { memoryStorage, type AppStorage, type CaptureStore, type StoreSeed } from '@tijori/capture';

/** What the browser gives: localStorage, or a stand-in in tests. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(i: number): string | null;
}

const PREFIX = 'tijori:';
const LEDGER = `${PREFIX}ledger`;
const SETTING = `${PREFIX}s:`;

interface Saved extends StoreSeed {
  v: 1;
}

function readLedger(kv: KeyValue): StoreSeed | undefined {
  try {
    const raw = kv.getItem(LEDGER);
    if (!raw) return undefined;
    const s = JSON.parse(raw) as Partial<Saved>;
    if (s.v !== 1) return undefined;
    return { accounts: s.accounts ?? [], categories: s.categories ?? [], rules: s.rules ?? [], entries: s.entries ?? [] };
  } catch {
    return undefined;
  }
}

const WRITES = ['saveAccount', 'saveCategory', 'removeAccount', 'saveEntry', 'deleteEntry', 'addRule'] as const;

/**
 * The web app's storage: the ledger and every setting kept in the browser, so a reload loses nothing.
 * Reads come from memory. Each change to the ledger is written back a moment later (and at once when the tab hides).
 * Messages, review items and the capture log stay in memory: the web has no SMS.
 */
export function browserStorage(kv: KeyValue, after: (fn: () => void) => void = (fn) => void setTimeout(fn, 250)): AppStorage & { flush(): void } {
  const inner = memoryStorage(readLedger(kv));
  let pending = false;
  let failed = false;
  const flush = (): void => {
    pending = false;
    const s = inner.store;
    const saved: Saved = { v: 1, accounts: s.accounts(), categories: s.categories(), rules: s.rules(), entries: s.entries() };
    try {
      kv.setItem(LEDGER, JSON.stringify(saved));
      failed = false;
    } catch {
      // Browser storage full: everything still works in this tab, and the next change tries again.
      failed = true;
    }
  };
  const schedule = (): void => {
    if (pending) return;
    pending = true;
    after(flush);
  };
  const wrap = (store: CaptureStore): CaptureStore => {
    const out = Object.create(store) as CaptureStore;
    for (const m of WRITES) {
      const fn = store[m] as (...a: unknown[]) => unknown;
      (out as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
        const r = fn.apply(store, a);
        schedule();
        return r;
      };
    }
    for (const k of Object.keys(store) as (keyof CaptureStore)[])
      if (!(WRITES as readonly string[]).includes(k) && typeof store[k] === 'function') (out as unknown as Record<string, unknown>)[k] = (store[k] as (...a: unknown[]) => unknown).bind(store);
    return out;
  };
  let view = wrap(inner.store);
  return {
    get store() {
      return view;
    },
    settings: {
      get: (k) => {
        try {
          return kv.getItem(SETTING + k);
        } catch {
          return null;
        }
      },
      set: (k, v) => {
        try {
          if (v === '') kv.removeItem(SETTING + k);
          else kv.setItem(SETTING + k, v);
        } catch {
          /* storage full or blocked: the value lives until the tab closes */
        }
      },
    },
    replace(seed) {
      inner.replace(seed);
      view = wrap(inner.store);
      flush();
      return view;
    },
    flush: () => {
      if (pending || failed) flush();
    },
  };
}

/** Every key this app keeps in the browser, for a full erase. */
export function clearBrowser(kv: KeyValue): void {
  const keys: string[] = [];
  for (let i = 0; i < kv.length; i++) {
    const k = kv.key(i);
    if (k?.startsWith(PREFIX)) keys.push(k);
  }
  for (const k of keys) kv.removeItem(k);
}
