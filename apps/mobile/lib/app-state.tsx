import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  balanceOf,
  checkBalance,
  money,
  ruleFromChoice,
  type Account,
  type Category,
  type CurrencyCode,
  type Entry,
} from '@tijori/core';
import { processMessage, type CaptureStore, type Candidate } from '@tijori/capture';
import { SEEDS, aRawMessage, type Seed } from '@tijori/test-kit';
import { createStore } from './store-factory';

let seq = 0;
const newId = (prefix: string): string => `${prefix}_${++seq}`;

/** MemoryStore on web, SqliteStore over on-device SQLite on native (#15) — see store-factory.ts
 *  and its store-factory.native.ts sibling. */
function storeFromSeed(seed: Seed): CaptureStore {
  return createStore({ accounts: seed.accounts, categories: seed.categories, rules: seed.rules, entries: seed.entries });
}

export interface InjectResult {
  outcome: ReturnType<typeof processMessage>;
}

export interface SetupInput {
  currencies: CurrencyCode[];
  banks: string[];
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
  reset: (seedName: keyof typeof SEEDS) => void;
  setTracking: (on: boolean) => void;
  /** Standing in for the real device's SMS inbox (native work, #15): while tracking is off, a
   *  message is queued here instead of reaching the pipeline, exactly as it would sit unread in
   *  the phone's own inbox; turning tracking back on is what finally runs it through. */
  injectSms: (sender: string, body: string, at: string) => InjectResult;
  confirmCandidate: (candidateId: string, categoryId: string, alwaysUse: boolean) => void;
  reviewNextCatchup: () => void;
  deleteEntry: (entryId: string) => void;
  undoDelete: () => void;
  canUndo: boolean;
  /** "<merchant|kind> deleted", for the undo toast. Null once there's nothing to undo. */
  lastDeletedLabel: string | null;
}

const AppStateContext = createContext<AppStateValue | null>(null);

/** Before sign-in or setup has run, there is nothing to seed yet: an empty, account-less store. */
const emptyStore = (): CaptureStore => createStore({ accounts: [], categories: [], rules: [], entries: [] });

export function AppStateProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<CaptureStore>(emptyStore());
  const offlineInbox = useRef<{ sender: string; body: string; at: string }[]>([]);
  const lastDeleted = useRef<Entry | null>(null);
  const [version, setVersion] = useState(0);
  const [trackingOn, setTrackingOn] = useState(true);
  const [catchup, setCatchup] = useState<Candidate[] | null>(null);
  const [catchupTotal, setCatchupTotal] = useState(0);
  const [signedIn, setSignedIn] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [lastDeletedLabel, setLastDeletedLabel] = useState<string | null>(null);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const reset = useCallback((seedName: keyof typeof SEEDS) => {
    storeRef.current = storeFromSeed(SEEDS[seedName]!);
    offlineInbox.current = [];
    lastDeleted.current = null;
    setTrackingOn(true);
    setCatchup(null);
    setCatchupTotal(0);
    setSignedIn(true);
    setOnboarded(true);
    setVersion((v) => v + 1);
  }, []);

  const completeSignIn = useCallback(() => setSignedIn(true), []);

  const completeSetup = useCallback(({ currencies, banks, openingCashMinor }: SetupInput) => {
    const primary = currencies[0] ?? 'AED';
    const cash: Account = { id: newId('acc'), profileId: 'me', currency: primary, kind: 'cash', institution: 'Cash wallet', smsSenders: [] };
    const bankAccounts: Account[] = banks.map((institution, i) => ({
      id: newId('acc'),
      profileId: 'me',
      currency: currencies[i % currencies.length] ?? primary,
      kind: 'bank',
      institution,
      smsSenders: [institution],
    }));
    const accounts = [cash, ...bankAccounts];
    const entries: Entry[] = openingCashMinor
      ? [{ id: newId('ent'), accountId: cash.id, kind: 'opening', money: { minor: openingCashMinor, currency: cash.currency }, occurredAt: new Date().toISOString().slice(0, 16), source: 'manual' }]
      : [];
    storeRef.current = createStore({ accounts, categories: SEEDS.baseline!.categories, rules: [], entries });
    setOnboarded(true);
    setVersion((v) => v + 1);
  }, []);

  const runThroughPipeline = useCallback((sender: string, body: string, at: string) => {
    const raw = aRawMessage({ sender, body, receivedAt: at });
    return processMessage(raw, { store: storeRef.current, trackingOn: true, newId });
  }, []);

  const injectSms = useCallback(
    (sender: string, body: string, at: string): InjectResult => {
      if (!trackingOn) {
        offlineInbox.current.push({ sender, body, at });
        bump();
        return { outcome: 'skipped' };
      }
      const outcome = runThroughPipeline(sender, body, at);
      bump();
      return { outcome };
    },
    [trackingOn, bump, runThroughPipeline],
  );

  const setTracking = useCallback(
    (on: boolean) => {
      setTrackingOn(on);
      if (on && offlineInbox.current.length > 0) {
        const before = new Set(storeRef.current.candidates().map((c) => c.id));
        for (const m of offlineInbox.current) runThroughPipeline(m.sender, m.body, m.at);
        offlineInbox.current = [];
        const fresh = storeRef.current.candidates().filter((c) => !before.has(c.id));
        setCatchup(fresh.length > 0 ? fresh : null);
        setCatchupTotal(fresh.length);
      }
      bump();
    },
    [bump, runThroughPipeline],
  );

  const confirmCandidate = useCallback(
    (candidateId: string, categoryId: string, alwaysUse: boolean) => {
      const store = storeRef.current;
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
    [bump],
  );

  const reviewNextCatchup = useCallback(() => {
    setCatchup((prev) => {
      if (!prev || prev.length === 0) return null;
      return prev.length > 1 ? prev : null;
    });
  }, []);

  const deleteEntry = useCallback(
    (entryId: string) => {
      const store = storeRef.current;
      const entry = store.entries().find((e) => e.id === entryId) ?? null;
      lastDeleted.current = entry;
      if (entry) {
        store.deleteEntry(entryId);
        setLastDeletedLabel(entry.merchant ?? entry.kind);
      }
      bump();
    },
    [bump],
  );

  const undoDelete = useCallback(() => {
    if (!lastDeleted.current) return;
    storeRef.current.saveEntry(lastDeleted.current);
    lastDeleted.current = null;
    setLastDeletedLabel(null);
    bump();
  }, [bump]);

  const accounts = useMemo(() => storeRef.current.accounts(), [version]);
  const categories = useMemo(() => storeRef.current.categories(), [version]);
  const candidates = useMemo(() => storeRef.current.candidates(), [version]);
  const events = useMemo(() => storeRef.current.events(), [version]);
  const netWorthByCurrency = useMemo(() => {
    const entries = storeRef.current.entries();
    const totals: Partial<Record<CurrencyCode, number>> = {};
    for (const acc of accounts) {
      const bal = balanceOf(acc.id, acc.currency, entries, new Date().toISOString());
      totals[acc.currency] = (totals[acc.currency] ?? 0) + bal.minor;
    }
    return totals;
  }, [accounts, version]);

  const value: AppStateValue = {
    store: storeRef.current,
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
    reviewNextCatchup,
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
    const app = balanceOf(accountId, currency, store.entries(), new Date().toISOString());
    return checkBalance(app, money(smsBalanceMinor, currency));
  }, [accountId, currency, smsBalanceMinor, store, version]);
}
