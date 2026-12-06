import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BANK_PROFILES,
  DEFAULT_CATEGORIES,
  balanceOf,
  checkBalance,
  money,
  ruleFromChoice,
  type Account,
  type Category,
  type CurrencyCode,
  type Entry,
} from '@tijori/core';
import { processMessage, type AppStorage, type CaptureStore, type Candidate, type Settings, type StoreSeed } from '@tijori/capture';
import { openStorage } from './store-factory';
import { newId } from './ids';
import { balanceAsOf, nowLocal } from './clock';
import { anchorAfter, keepBalance } from './backdate';
import { BANK_CONFIG_KEY, accountForSender, applyFdMessage, configFor, fdMessageFor, profilesWithTemplates, type BankConfigs } from './bank-config';
import { DEPOSITS_KEY, type Deposit } from './investments';
import { readJson, writeJson } from './persisted';

const SIGNED_IN = 'signedIn';
const ONBOARDED = 'onboarded';

export interface InjectResult {
  outcome: ReturnType<typeof processMessage>;
  /** The new detected transaction, when the outcome is 'candidate'. */
  candidate?: Candidate;
  /** Something else worth an alert, such as a deposit added from a bank message. */
  notice?: { title: string; text: string };
}

export interface CustomBank {
  name: string;
  currency: CurrencyCode;
  senders: string[];
}

export interface SetupInput {
  currencies: CurrencyCode[];
  banks: string[];
  /** Banks Tijori has no built-in profile for, with the SMS sender names the user typed. */
  customBanks?: CustomBank[];
  openingCashMinor: number;
}

interface AppStateValue {
  store: CaptureStore;
  signedIn: boolean;
  onboarded: boolean;
  completeSignIn: () => void;
  completeSetup: (input: SetupInput) => void;
  /** Bumps on every mutation. Read it (even just destructure it) in a component that must
   *  re-render after a store write; the store's own methods don't trigger React updates on their own. */
  version: number;
  trackingOn: boolean;
  /** Set once tracking resumes after being off, while its candidates are still unreviewed. */
  catchup: Candidate[] | null;
  /** How many candidates the catch-up batch started with, so the prompt can show "2 of 3" even
   *  after the first one or two have already been confirmed and dropped from `catchup`. */
  catchupTotal: number;
  candidates: Candidate[];
  events: ReturnType<CaptureStore['events']>;
  accounts: Account[];
  categories: Category[];
  netWorthByCurrency: Partial<Record<CurrencyCode, number>>;
  /** Replaces the whole ledger with `seed` and marks sign-in and setup as done. Test harness only. */
  reset: (seed: StoreSeed) => void;
  /** Persisted key/value facts (last SMS scan time and the like). */
  settings: Settings;
  setTracking: (on: boolean) => void;
  /** Standing in for the real device's SMS inbox (native work, #15): while tracking is off, a
   *  message is queued here instead of reaching the pipeline, exactly as it would sit unread in
   *  the phone's own inbox; turning tracking back on is what finally runs it through. */
  injectSms: (sender: string, body: string, at: string) => InjectResult;
  confirmCandidate: (candidateId: string, categoryId: string, alwaysUse: boolean) => void;
  /** Saves a manually entered entry and refreshes every screen that lists entries. */
  /** Drops a detected message without saving it (not spending, or not mine). */
  ignoreCandidate: (candidateId: string) => void;
  addEntry: (entry: Entry) => void;
  /** Adds an entry from the past. With keepBalance, the balance update after it absorbs the amount,
   *  so today's balance stays as the user set it. */
  addPastEntry: (entry: Entry, keepBalance: boolean) => void;
  /** Creates a spending category (for a budget like "Vacation") and returns it. Reuses one with the same name. */
  addCategory: (name: string) => Category;
  /** Renames a category everywhere it shows. */
  renameCategory: (categoryId: string, name: string) => void;
  /** Adds a bank, card or wallet, or saves edits to one. */
  saveAccount: (account: Account) => void;
  /** Removes an account; its past entries stay in history. */
  removeAccount: (accountId: string) => void;
  deleteEntry: (entryId: string) => void;
  undoDelete: () => void;
  canUndo: boolean;
  /** "<merchant|kind> deleted", for the undo toast. Null once there's nothing to undo. */
  lastDeletedLabel: string | null;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children, storage: injected }: { children: ReactNode; storage?: AppStorage }) {
  // Opened once per launch. Re-running this on every render would reopen (and on a device,
  // wipe) the database each time a screen updated.
  const [storage] = useState<AppStorage>(() => injected ?? openStorage());
  const offlineInbox = useRef<{ sender: string; body: string; at: string }[]>([]);
  const lastDeleted = useRef<Entry | null>(null);
  const [version, setVersion] = useState(0);
  const [trackingOn, setTrackingOn] = useState(true);
  const [catchup, setCatchup] = useState<Candidate[] | null>(null);
  const [catchupTotal, setCatchupTotal] = useState(0);
  const [signedIn, setSignedIn] = useState(() => storage.settings.get(SIGNED_IN) === '1');
  const [onboarded, setOnboarded] = useState(() => storage.settings.get(ONBOARDED) === '1');
  const [lastDeletedLabel, setLastDeletedLabel] = useState<string | null>(null);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const reset = useCallback(
    (seed: StoreSeed) => {
      storage.replace(seed);
      storage.settings.set(SIGNED_IN, '1');
      storage.settings.set(ONBOARDED, '1');
      offlineInbox.current = [];
      lastDeleted.current = null;
      setTrackingOn(true);
      setCatchup(null);
      setCatchupTotal(0);
      setSignedIn(true);
      setOnboarded(true);
      setVersion((v) => v + 1);
    },
    [storage],
  );

  const completeSignIn = useCallback(() => {
    storage.settings.set(SIGNED_IN, '1');
    setSignedIn(true);
  }, [storage]);

  const completeSetup = useCallback(
    ({ currencies, banks, customBanks = [], openingCashMinor }: SetupInput) => {
      const primary = currencies[0] ?? 'AED';
      const cash: Account = { id: newId('acc'), profileId: 'me', currency: primary, kind: 'cash', institution: 'Cash wallet', smsSenders: [] };
      const bankAccounts: Account[] = banks.map((institution) => {
        // A bank's real SMS sender IDs and currency come from its profile, not its display name.
        const profile = BANK_PROFILES.find((p) => p.bank === institution);
        return {
          id: newId('acc'),
          profileId: 'me',
          currency: profile?.currency ?? primary,
          kind: 'bank',
          institution,
          smsSenders: profile ? [...profile.senders] : [institution],
        };
      });
      const custom: Account[] = customBanks.map((b) => ({ id: newId('acc'), profileId: 'me', currency: b.currency, kind: 'bank', institution: b.name, smsSenders: b.senders }));
      const accounts = [cash, ...bankAccounts, ...custom];
      const entries: Entry[] = openingCashMinor
        ? [{ id: newId('ent'), accountId: cash.id, kind: 'opening', money: { minor: openingCashMinor, currency: cash.currency }, occurredAt: nowLocal(), source: 'manual' }]
        : [];
      storage.replace({ accounts, categories: DEFAULT_CATEGORIES, rules: [], entries });
      storage.settings.set(ONBOARDED, '1');
      setOnboarded(true);
      setVersion((v) => v + 1);
    },
    [storage],
  );

  const runThroughPipeline = useCallback(
    (sender: string, body: string, at: string): InjectResult => {
      const accounts = storage.store.accounts();
      const configs = readJson<BankConfigs>(storage.settings, BANK_CONFIG_KEY, {});
      // FD messages (bookings, renewals, maturities) update Fixed deposits instead of becoming spends.
      const account = accountForSender(accounts, sender);
      const fd = account ? fdMessageFor(account, configFor(configs, account), body) : null;
      if (account && fd) {
        const r = applyFdMessage(readJson<Deposit[]>(storage.settings, DEPOSITS_KEY, []), fd, account, at, newId);
        writeJson(storage.settings, DEPOSITS_KEY, r.deposits);
        if (r.entry) storage.store.saveEntry(r.entry);
        return { outcome: 'saved', notice: { title: r.title, text: r.text } };
      }
      const raw = { id: newId('raw'), sender, body, receivedAt: at };
      // Built-in bank profiles, a general one for every bank the user added, and messages they taught Tijori.
      return { outcome: processMessage(raw, { store: storage.store, trackingOn: true, newId, profiles: profilesWithTemplates(accounts, configs) }) };
    },
    [storage],
  );

  const injectSms = useCallback(
    (sender: string, body: string, at: string): InjectResult => {
      if (!trackingOn) {
        offlineInbox.current.push({ sender, body, at });
        bump();
        return { outcome: 'skipped' };
      }
      const before = new Set(storage.store.candidates().map((c) => c.id));
      const result = runThroughPipeline(sender, body, at);
      const candidate = result.outcome === 'candidate' ? storage.store.candidates().find((c) => !before.has(c.id)) : undefined;
      bump();
      return candidate ? { ...result, candidate } : result;
    },
    [trackingOn, bump, runThroughPipeline, storage],
  );

  const setTracking = useCallback(
    (on: boolean) => {
      setTrackingOn(on);
      if (on && offlineInbox.current.length > 0) {
        const before = new Set(storage.store.candidates().map((c) => c.id));
        for (const m of offlineInbox.current) runThroughPipeline(m.sender, m.body, m.at);
        offlineInbox.current = [];
        const fresh = storage.store.candidates().filter((c) => !before.has(c.id));
        setCatchup(fresh.length > 0 ? fresh : null);
        setCatchupTotal(fresh.length);
      }
      bump();
    },
    [bump, runThroughPipeline, storage],
  );

  const confirmCandidate = useCallback(
    (candidateId: string, categoryId: string, alwaysUse: boolean) => {
      const store = storage.store;
      const candidate = store.candidates().find((c) => c.id === candidateId);
      if (!candidate) return;
      const entry: Entry = {
        id: newId('ent'),
        accountId: candidate.accountId,
        kind: candidate.money.minor < 0 ? 'expense' : 'income',
        money: candidate.money,
        occurredAt: candidate.occurredAt,
        source: 'sms',
        rawMessageId: candidate.rawMessageId,
        categoryId,
        ...(candidate.merchant ? { merchant: candidate.merchant } : {}),
      };
      store.saveEntry(entry);
      if (alwaysUse && candidate.merchant) store.addRule(ruleFromChoice(candidate.merchant, categoryId, newId('rule')));
      store.removeCandidate(candidateId);
      setCatchup((prev) => (prev ? prev.filter((c) => c.id !== candidateId) : prev));
      bump();
    },
    [bump, storage],
  );

  const addCategory = useCallback(
    (name: string): Category => {
      const clean = name.trim();
      const same = storage.store.categories().find((c) => c.kind === 'expense' && c.name.toLowerCase() === clean.toLowerCase());
      if (same) return same;
      const category: Category = { id: newId('cat'), name: clean, kind: 'expense' };
      storage.store.saveCategory(category);
      bump();
      return category;
    },
    [bump, storage],
  );

  const renameCategory = useCallback(
    (categoryId: string, name: string) => {
      const c = storage.store.categories().find((x) => x.id === categoryId);
      if (!c || !name.trim()) return;
      storage.store.saveCategory({ ...c, name: name.trim() });
      bump();
    },
    [bump, storage],
  );

  const saveAccount = useCallback(
    (account: Account) => {
      storage.store.saveAccount(account);
      bump();
    },
    [bump, storage],
  );

  const removeAccount = useCallback(
    (accountId: string) => {
      storage.store.removeAccount(accountId);
      bump();
    },
    [bump, storage],
  );

  const ignoreCandidate = useCallback(
    (candidateId: string) => {
      storage.store.removeCandidate(candidateId);
      setCatchup((prev) => (prev ? prev.filter((c) => c.id !== candidateId) : prev));
      bump();
    },
    [bump, storage],
  );

  const addEntry = useCallback(
    (entry: Entry) => {
      storage.store.saveEntry(entry);
      bump();
    },
    [bump, storage],
  );

  const addPastEntry = useCallback(
    (entry: Entry, keep: boolean) => {
      const anchor = keep ? anchorAfter(storage.store.entries(), entry.accountId, entry.occurredAt) : undefined;
      if (anchor) {
        storage.store.deleteEntry(anchor.id);
        storage.store.saveEntry(keepBalance(anchor, entry));
      }
      storage.store.saveEntry(entry);
      bump();
    },
    [bump, storage],
  );

  const deleteEntry = useCallback(
    (entryId: string) => {
      const store = storage.store;
      const entry = store.entries().find((e) => e.id === entryId) ?? null;
      lastDeleted.current = entry;
      if (entry) {
        store.deleteEntry(entryId);
        setLastDeletedLabel(entry.merchant ?? entry.kind);
      }
      bump();
    },
    [bump, storage],
  );

  const undoDelete = useCallback(() => {
    if (!lastDeleted.current) return;
    storage.store.saveEntry(lastDeleted.current);
    lastDeleted.current = null;
    setLastDeletedLabel(null);
    bump();
  }, [bump, storage]);

  const accounts = useMemo(() => storage.store.accounts(), [version]);
  const categories = useMemo(() => storage.store.categories(), [version]);
  const candidates = useMemo(() => storage.store.candidates(), [version]);
  const events = useMemo(() => storage.store.events(), [version]);
  const netWorthByCurrency = useMemo(() => {
    const entries = storage.store.entries();
    const totals: Partial<Record<CurrencyCode, number>> = {};
    for (const acc of accounts) {
      const bal = balanceOf(acc.id, acc.currency, entries, balanceAsOf());
      totals[acc.currency] = (totals[acc.currency] ?? 0) + bal.minor;
    }
    return totals;
  }, [accounts, version]);

  const value: AppStateValue = {
    store: storage.store,
    settings: storage.settings,
    signedIn,
    onboarded,
    completeSignIn,
    completeSetup,
    version,
    trackingOn,
    catchup,
    catchupTotal,
    candidates,
    events,
    accounts,
    categories,
    netWorthByCurrency,
    reset,
    setTracking,
    injectSms,
    confirmCandidate,
    ignoreCandidate,
    addCategory,
    renameCategory,
    saveAccount,
    removeAccount,
    addEntry,
    addPastEntry,
    deleteEntry,
    undoDelete,
    canUndo: lastDeleted.current !== null,
    lastDeletedLabel,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}

/** Re-checks an account's balance against what the latest SMS reported, for the Wealth screen. */
export function useBalanceGap(accountId: string, currency: CurrencyCode, smsBalanceMinor: number) {
  const { store, version } = useAppState();
  return useMemo(() => {
    void version;
    const app = balanceOf(accountId, currency, store.entries(), balanceAsOf());
    return checkBalance(app, money(smsBalanceMinor, currency));
  }, [accountId, currency, smsBalanceMinor, store, version]);
}
