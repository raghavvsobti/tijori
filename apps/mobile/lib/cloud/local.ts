import type { Account, Category, CategoryRule, Entry } from '@tijori/core';
import type { CaptureStore, Settings, StoreSeed } from '@tijori/capture';
import { KNOWN_SETTING_KEYS, put } from '../backup';
import { touch } from '../persisted';
import { isPersonAccount } from '../people';
import { canon, type Kind, type LocalRec } from './sync';

/** Settings that stay on each phone: how this phone looks and locks, secrets, files that live here, and prices each phone fetches for itself. */
export const PHONE_ONLY_SETTINGS = new Set<string>([
  'appLock',
  'appearance',
  'homeView',
  'simpleMode',
  'notifySettings',
  'userName',
  'lastScanAt',
  'brokerKeys',
  'investSync',
  'priceStatus',
  'investHistory',
  'docs',
  'receipts',
  'reports',
  'calendarScale',
  'fxRates',
  'metalRates',
  // SplitMoney groups sync with friends on their own, never through the family Tijori.
  'splitData',
]);

/** The settings a family shares: budgets, bills, goals, loans, holdings and the rest of the money data. */
export const SHARED_SETTINGS: readonly string[] = KNOWN_SETTING_KEYS.filter((k) => !PHONE_ONLY_SETTINGS.has(k));
const shared = new Set(SHARED_SETTINGS);

type Ledger = Pick<CaptureStore, 'accounts' | 'categories' | 'rules' | 'entries'>;

/** Everything on this phone that syncs, as text rows. */
export function snapshot(store: Ledger, settings: Settings): LocalRec[] {
  const out: LocalRec[] = [];
  // Accounts and entries of people this phone watches belong to their Tijori, never to this one.
  const theirs = new Set(
    store
      .accounts()
      .filter(isPersonAccount)
      .map((a) => a.id),
  );
  for (const a of store.accounts()) if (!theirs.has(a.id)) out.push({ kind: 'account', id: a.id, json: canon(a) });
  for (const c of store.categories()) out.push({ kind: 'category', id: c.id, json: canon(c) });
  for (const r of store.rules()) out.push({ kind: 'rule', id: r.id, json: canon(r) });
  for (const e of store.entries()) if (!theirs.has(e.accountId)) out.push({ kind: 'entry', id: e.id, json: canon(e) });
  for (const k of SHARED_SETTINGS) {
    const v = settings.get(k);
    if (v !== null && v !== '') out.push({ kind: 'setting', id: k, json: v });
  }
  return out;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMoney = (m: unknown) => isObj(m) && Number.isInteger(m.minor) && typeof m.currency === 'string';

/** A row from another phone, checked before it touches the ledger. A damaged row is dropped, never half-written. */
export function parsed(rec: LocalRec): Account | Category | CategoryRule | Entry | null {
  let o: unknown;
  try {
    o = JSON.parse(rec.json);
  } catch {
    return null;
  }
  if (!isObj(o) || o.id !== rec.id) return null;
  if (rec.kind === 'account') return typeof o.currency === 'string' && typeof o.institution === 'string' && Array.isArray(o.smsSenders) ? (o as unknown as Account) : null;
  if (rec.kind === 'category') return typeof o.name === 'string' && typeof o.kind === 'string' ? (o as unknown as Category) : null;
  if (rec.kind === 'rule') return typeof o.categoryId === 'string' && Array.isArray(o.keywords) ? (o as unknown as CategoryRule) : null;
  if (rec.kind === 'entry') return typeof o.accountId === 'string' && typeof o.kind === 'string' && isMoney(o.money) && typeof o.occurredAt === 'string' ? (o as unknown as Entry) : null;
  return null;
}

const ORDER: Record<Kind, number> = { account: 0, category: 1, rule: 2, entry: 3, setting: 4 };

/** Writes changes from other phones into this phone, row by row. Returns how many rows changed. Messages waiting for review and the activity log are left alone. */
export function applyChanges(store: CaptureStore, settings: Settings, upserts: readonly LocalRec[], removes: readonly { kind: Kind; id: string }[]): number {
  let n = 0;
  for (const r of removes) {
    if (r.kind === 'entry') store.deleteEntry(r.id);
    else if (r.kind === 'account') store.removeAccount(r.id);
    else if (r.kind === 'setting' && shared.has(r.id)) {
      settings.set(r.id, '');
      touch(r.id);
    } else continue; // categories and rules are never deleted, only hidden through a setting
    n++;
  }
  const haveRule = new Set(store.rules().map((r) => r.id));
  for (const rec of [...upserts].sort((a, b) => ORDER[a.kind] - ORDER[b.kind])) {
    if (rec.kind === 'setting') {
      if (!shared.has(rec.id)) continue;
      put(settings, rec.id, rec.json);
      n++;
      continue;
    }
    const o = parsed(rec);
    if (!o) continue;
    if (rec.kind === 'account') store.saveAccount(o as Account);
    else if (rec.kind === 'category') store.saveCategory(o as Category);
    else if (rec.kind === 'rule') {
      if (haveRule.has(rec.id)) continue;
      store.addRule(o as CategoryRule);
    } else {
      store.deleteEntry(rec.id);
      store.saveEntry(o as Entry);
    }
    n++;
  }
  return n;
}

/** For a phone joining a family: the whole ledger and shared settings as the family has them, replacing what was here. */
export function toSeed(upserts: readonly LocalRec[]): { seed: StoreSeed; settings: Record<string, string> } {
  const seed: StoreSeed = { accounts: [], categories: [], rules: [], entries: [] };
  const settings: Record<string, string> = {};
  for (const rec of upserts) {
    if (rec.kind === 'setting') {
      if (shared.has(rec.id)) settings[rec.id] = rec.json;
      continue;
    }
    const o = parsed(rec);
    if (!o) continue;
    if (rec.kind === 'account') seed.accounts.push(o as Account);
    else if (rec.kind === 'category') seed.categories.push(o as Category);
    else if (rec.kind === 'rule') seed.rules.push(o as CategoryRule);
    else seed.entries.push(o as Entry);
  }
  seed.entries.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return { seed, settings };
}
