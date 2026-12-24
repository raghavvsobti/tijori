import { DEFAULT_CATEGORIES, type Account, type Category, type CategoryRule, type CurrencyCode, type Entry } from '@tijori/core';
import type { Settings, StoreSeed } from '@tijori/capture';
import { writeJson } from './persisted';

/** A full copy of what Tijori keeps on the phone: every settings value and the whole ledger. */
export interface Backup {
  app: 'tijori';
  version: number;
  createdAt: string;
  settings: Record<string, string>;
  ledger: { accounts: Account[]; categories: Category[]; rules: CategoryRule[]; entries: Entry[] };
}

export const BACKUP_VERSION = 1;
/** When the last backup file was made, local `YYYY-MM-DDTHH:mm`. Device-only: never backed up. */
export const LAST_BACKUP_KEY = 'lastBackupAt';

/** Every settings key the app writes today. The Settings interface cannot list its keys, so this
 *  list is the source of truth; a storage that has `keys()` adds anything missing from it.
 *  Add new keys here when a feature starts storing something. */
export const KNOWN_SETTING_KEYS = [
  'appLock',
  'lockDoor',
  'appIcon',
  'exportKinds',
  'flowOffCategories',
  'investHistory',
  'investCore',
  'budgetsOffCategories',
  'billSplits',
  'byaazLoans',
  'byaazInvoiceNo',
  'invoices',
  'invoiceProfile',
  'bills',
  'cardSettings',
  'categoryRules',
  'hiddenCategories',
  'homeView',
  'insurancePolicies',
  'savingsGoals',
  'taxSettings',
  'appearance',
  'audits',
  'bankConfigs',
  'bankDetails',
  'docs',
  'reports',
  'brokerKeys',
  'budgets',
  'loans',
  'countOff',
  'calendarColors',
  'calendarScale',
  'categoryLooks',
  'dayNotes',
  'deposits',
  'fxRates',
  'giveTake',
  'investSync',
  'lastScanAt',
  'metalRates',
  'netWorthHistory',
  'notifySettings',
  'otherAssets',
  'priceStatus',
  'properties',
  'receipts',
  'simpleMode',
  'sips',
  'splitData',
  'stocks',
  'userName',
] as const;

/** This phone's link to the family's cloud copy: where it is, the sign-in, the data key and how far sync has read. */
export const CLOUD_KEYS = ['cloudConfig', 'cloudSession', 'cloudVault', 'cloudState', 'cloudStatus', 'cloudPending', 'cloudWatch', 'cloudWatchState', 'personScope'] as const;

/** Device facts that must not travel to another phone or overwrite the current one on restore. */
/** SplitMoney's group keys, sync place and status: they belong to this phone only (see lib/split/sync.ts). */
export const SPLIT_DEVICE_KEYS = ['splitMeta', 'splitStatus', 'splitPending', 'splitRing'] as const;

export const DEVICE_ONLY_KEYS = new Set<string>(['reports', 'khazanchi', 'khazanchiChat', 'khazanchiModels', 'signedIn', 'onboarded', 'askedNotify', 'scheduledReminders', LAST_BACKUP_KEY, ...CLOUD_KEYS, ...SPLIT_DEVICE_KEYS]);

export function settingKeys(settings: Settings, extra: readonly string[] = []): string[] {
  const listed = (settings as Settings & { keys?: () => string[] }).keys?.() ?? [];
  return [...new Set([...KNOWN_SETTING_KEYS, ...extra, ...listed])].filter((k) => !DEVICE_ONLY_KEYS.has(k)).sort();
}

export interface LedgerSource {
  accounts(): Account[];
  categories(): Category[];
  rules(): CategoryRule[];
  entries(): Entry[];
}

export function buildBackup(settings: Settings, store: LedgerSource, createdAt: string, keys = settingKeys(settings)): Backup {
  const values: Record<string, string> = {};
  for (const k of keys) {
    const v = settings.get(k);
    if (v !== null && v !== '') values[k] = v;
  }
  return {
    app: 'tijori',
    version: BACKUP_VERSION,
    createdAt,
    settings: values,
    ledger: { accounts: store.accounts(), categories: store.categories(), rules: store.rules(), entries: store.entries() },
  };
}

export const backupFileName = (createdAt: string): string => `tijori-backup-${createdAt.slice(0, 16).replace(/[T:]/g, '-')}.json`;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMoney = (m: unknown) => isObj(m) && Number.isInteger(m.minor) && typeof m.currency === 'string';

/** Checks a parsed file before anything is written. Every entry, account and category is checked, so a
 *  half-broken file is refused whole instead of restored halfway. */
export function validateBackup(raw: unknown): { ok: true; backup: Backup } | { ok: false; error: string } {
  if (!isObj(raw) || raw.app !== 'tijori') return { ok: false, error: 'This is not a Tijori backup.' };
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) return { ok: false, error: 'This backup is from a newer Tijori. Update the app first.' };
  if (!isObj(raw.settings) || !Object.values(raw.settings).every((v) => typeof v === 'string')) return { ok: false, error: 'The backup settings are damaged.' };
  const l = raw.ledger;
  if (!isObj(l) || !Array.isArray(l.accounts) || !Array.isArray(l.categories) || !Array.isArray(l.entries)) return { ok: false, error: 'The backup ledger is damaged.' };
  if (!l.accounts.every((a) => isObj(a) && typeof a.id === 'string' && typeof a.currency === 'string' && Array.isArray(a.smsSenders))) return { ok: false, error: 'An account in the backup is damaged.' };
  if (!l.categories.every((c) => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string')) return { ok: false, error: 'A category in the backup is damaged.' };
  if (!l.entries.every((e) => isObj(e) && typeof e.id === 'string' && typeof e.accountId === 'string' && typeof e.kind === 'string' && isMoney(e.money) && typeof e.occurredAt === 'string'))
    return { ok: false, error: 'An entry in the backup is damaged.' };
  const rules = Array.isArray(l.rules) ? l.rules : [];
  return {
    ok: true,
    backup: {
      app: 'tijori',
      version: raw.version,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
      settings: raw.settings as Record<string, string>,
      ledger: { accounts: l.accounts as Account[], categories: l.categories as Category[], rules: rules as CategoryRule[], entries: l.entries as Entry[] },
    },
  };
}

export function parseBackup(text: string): ReturnType<typeof validateBackup> {
  try {
    return validateBackup(JSON.parse(text));
  } catch {
    return { ok: false, error: 'This file is not a readable backup.' };
  }
}

/** Where restore and delete write: the app's ledger reset (AppState.reset) and its settings. */
export interface RestoreTarget {
  reset: (seed: StoreSeed) => void;
  settings: Settings;
}

/** Writes one stored value so open screens refresh: JSON values go through writeJson (which tells
 *  every usePersisted hook), plain strings straight to settings. */
export function put(settings: Settings, key: string, raw: string): void {
  try {
    writeJson(settings, key, JSON.parse(raw));
  } catch {
    settings.set(key, raw);
  }
}

/** Replaces the ledger and settings with the backup's. Keys the backup does not hold are cleared, so
 *  nothing from the old data mixes in. Device-only keys are left alone. */
export function restoreBackup(b: Backup, target: RestoreTarget, keys = settingKeys(target.settings)): void {
  target.reset({ accounts: b.ledger.accounts, categories: b.ledger.categories, rules: b.ledger.rules, entries: b.ledger.entries });
  for (const k of new Set([...keys, ...Object.keys(b.settings)])) {
    if (DEVICE_ONLY_KEYS.has(k)) continue;
    const v = b.settings[k];
    if (v === undefined) target.settings.set(k, '');
    else put(target.settings, k, v);
  }
}

/** Empties the ledger and clears every known setting, then marks setup as not done so the next
 *  launch starts fresh. */
export function wipeAll(target: RestoreTarget, keys = settingKeys(target.settings)): void {
  // Unlink from the cloud before anything else: an emptied phone that stayed linked would empty the family's copy too.
  for (const k of CLOUD_KEYS) target.settings.set(k, '');
  target.reset({ accounts: [], categories: DEFAULT_CATEGORIES, rules: [], entries: [] });
  for (const k of keys) target.settings.set(k, '');
  target.settings.set(LAST_BACKUP_KEY, '');
  target.settings.set('onboarded', '0');
}

/** Quotes commas and quotes, and defuses text a spreadsheet would run as a formula. */
const csvCell = (v: string): string => {
  const safe = /^[=+@]|^-(?!\d)/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const decimal = (minor: number): string => `${minor < 0 ? '-' : ''}${Math.floor(Math.abs(minor) / 100)}.${String(Math.abs(minor) % 100).padStart(2, '0')}`;

export interface CsvPick {
  accountId?: string;
  currency?: CurrencyCode;
}

/** Entries as a spreadsheet, oldest first, one account or one currency at a time (never mixing currencies). */
export function entriesCsv(entries: readonly Entry[], accounts: readonly Account[], categories: readonly Category[], pick: CsvPick): string {
  const acc = new Map(accounts.map((a) => [a.id, a]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const rows = entries.filter((e) => (!pick.accountId || e.accountId === pick.accountId) && (!pick.currency || e.money.currency === pick.currency)).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const head = ['Date', 'Time', 'Account', 'Kind', 'Category', 'Merchant', 'Amount', 'Currency', 'Note', 'Source'];
  const lines = rows.map((e) => {
    const a = acc.get(e.accountId);
    const account = !a ? 'Unknown account' : a.last4 ? `${a.institution} ${a.last4}` : a.institution;
    return [e.occurredAt.slice(0, 10), e.occurredAt.slice(11, 16), account, e.kind, (e.categoryId && cat.get(e.categoryId)) ?? '', e.merchant ?? '', decimal(e.money.minor), e.money.currency, e.note ?? '', e.source].map(csvCell).join(',');
  });
  return [head.join(','), ...lines].join('\n') + '\n';
}

export const csvFileName = (label: string, at: string): string =>
  `tijori-${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${at.slice(0, 10)}.csv`;
