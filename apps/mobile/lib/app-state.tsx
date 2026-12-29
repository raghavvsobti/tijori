import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { bigBill } from './shop';
import {
  formatMoney,
  BANK_PROFILES,
  DEFAULT_CATEGORIES,
  DEPOSIT_CATEGORY_ID,
  GIVE_TAKE_CATEGORY_ID,
  PAIR_MINUTES,
  TRANSFER_CATEGORY_ID,
  asTransfer,
  entryKindFor,
  findPartner,
  looksLikeTransfer,
  transferCategory,
  balanceOf,
  checkBalance,
  money,
  ruleFromChoice,
  type Account,
  type Category,
  type CategoryKind,
  type CurrencyCode,
  type Entry,
  type Money,
} from '@tijori/core';
import { fixCardPayments, fixForeignSpends, foreignAmount, foreignNote, processMessage, type AppStorage, type CaptureStore, type Candidate, type Settings, type StoreSeed } from '@tijori/capture';
import { openStorage } from './store-factory';
import { newId } from './ids';
import { balanceAsOf, nowLocal } from './clock';
import { anchorAfter, keepBalance } from './backdate';
import { BANK_CONFIG_KEY, accountForSender, applyFdMessage, configFor, fdMessageFor, profilesWithTemplates, type BankConfigs } from './bank-config';
import { DEPOSITS_KEY, type Deposit } from './investments';
import { BUDGETS_KEY, PEOPLE_KEY, readJson, usePersisted, writeJson, type Budget, type Person } from './persisted';
import { applyGiveTake, giveTakeNote, type PersonPick } from './give-take-link';
import { SCOPE_KEY, personTag, scopedStore, setPersonLabels, type Scope } from './people';
import { applyEntryReplacement } from './pot-import';
import { liveRate } from './fx';
import { METAL_RATES_KEY, type MetalRates } from './metals';
import { POTS_KEY, potLinks, type PotSettings } from './pots';
import { CATEGORY_RULES_KEY, HIDDEN_CATEGORIES_KEY, dropRule, isUserMade, suggestWithRules, type CategoryKeywordRule } from './category-rules';

const SIGNED_IN = 'signedIn';
const ONBOARDED = 'onboarded';

export interface InjectResult {
  outcome: ReturnType<typeof processMessage>;
  /** The new detected transaction, when the outcome is 'candidate'. */
  candidate?: Candidate;
  /** Set when this spend is at least twice the usual bill at the same shop. */
  big?: { usualMinor: number; times: number };
  /** Something else worth an alert, such as a deposit added from a bank message. `link` is where a tap goes. */
  notice?: { title: string; text: string; link?: string };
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
  /** The ledger as the chosen scope sees it: only your money, one followed person's, or everyone's. Writes go to the real store. */
  store: CaptureStore;
  /** Everything on this phone, every person. Cloud sync and backups read this. */
  rawStore: CaptureStore;
  /** Whose money the screens show. */
  scope: Scope;
  setScope: (s: Scope) => void;
  /** People this phone follows, by tag, with the name it calls them. */
  people: { tag: string; label: string }[];
  signedIn: boolean;
  onboarded: boolean;
  completeSignIn: () => void;
  completeSetup: (input: SetupInput) => void;
  /** Bumps on every mutation. Read it (even just destructure it) in a component that must
   *  re-render after a store write; the store's own methods don't trigger React updates on their own. */
  version: number;
  /** Redraws every screen after the store was written from outside the app's own actions (cloud sync). */
  refresh: () => void;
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
  /** Bank and cash balance per currency. Credit cards are not counted here. */
  netWorthByCurrency: Partial<Record<CurrencyCode, number>>;
  /** What is owed on credit cards per currency. Kept apart from balance and net worth. */
  cardOwedByCurrency: Partial<Record<CurrencyCode, number>>;
  /** Replaces the whole ledger with `seed` and marks sign-in and setup as done. Test harness only. */
  reset: (seed: StoreSeed) => void;
  /** Persisted key/value facts (last SMS scan time and the like). */
  settings: Settings;
  setTracking: (on: boolean) => void;
  /** Standing in for the real device's SMS inbox (native work, #15): while tracking is off, a
   *  message is queued here instead of reaching the pipeline, exactly as it would sit unread in
   *  the phone's own inbox; turning tracking back on is what finally runs it through. */
  injectSms: (sender: string, body: string, at: string) => InjectResult;
  confirmCandidate: (candidateId: string, categoryId: string, alwaysUse: boolean, person?: PersonPick) => void;
  /** Saves a manually entered entry and refreshes every screen that lists entries. */
  /** Drops a detected message without saving it (not spending, or not mine). */
  ignoreCandidate: (candidateId: string) => void;
  addEntry: (entry: Entry) => void;
  /** Adds an entry from the past. With keepBalance, the balance update after it absorbs the amount,
   *  so today's balance stays as the user set it. */
  addPastEntry: (entry: Entry, keepBalance: boolean) => void;
  /** Creates a spending category (for a budget like "Vacation") and returns it. Reuses one with the same name. */
  addCategory: (name: string, kind?: CategoryKind) => Category;
  /** Deletes a user-made category with no entries: hides it everywhere and drops its keyword rule. */
  removeCategory: (categoryId: string) => void;
  /** Renames a category everywhere it shows. */
  renameCategory: (categoryId: string, name: string) => void;
  /** Adds a bank, card or wallet, or saves edits to one. */
  saveAccount: (account: Account) => void;
  /** Removes an account; its past entries stay in history. */
  removeAccount: (accountId: string) => void;
  deleteEntry: (entryId: string) => void;
  /** Swaps a set of entries for another in one step, as a statement import does. */
  replaceEntries: (removeIds: readonly string[], add: readonly Entry[]) => void;
  /** Saves edits to an existing entry (same id): category, note, merchant, time, account. */
  updateEntry: (entry: Entry) => void;
  /** Turns found pairs into linked transfers and files lone transfer-category entries as transfers. Returns how many entries changed. */
  fixTransfers: (pairs: readonly (readonly [Entry, Entry])[], singles: readonly Entry[]) => number;
  undoDelete: () => void;
  canUndo: boolean;
  /** "<merchant|kind> deleted", for the undo toast. Null once there's nothing to undo. */
  lastDeletedLabel: string | null;
}

type Store = AppStorage['store'];

/**
 * Saves an entry. A transfer with no twin yet looks for the other leg on another account (a saved entry or a
 * waiting SMS) and links both, so the move counts as neither spending nor earning.
 */
function linkTransfer(store: Store, entry: Entry): void {
  if (entry.kind !== 'transfer' || entry.transferId) {
    store.saveEntry(entry);
    return;
  }
  const entries = store.entries().filter((e) => e.id !== entry.id && !e.transferId && (e.kind === 'expense' || e.kind === 'income' || e.kind === 'transfer'));
  const candidates = store.candidates();
  const twin = findPartner(entry, [...entries.map((e) => ({ ...e, isCandidate: false as const })), ...candidates.map((c) => ({ ...c, isCandidate: true as const }))], PAIR_MINUTES);
  if (!twin) {
    store.saveEntry(entry);
    return;
  }
  const transferId = newId('trf');
  let other: Entry;
  if (twin.isCandidate) {
    store.removeCandidate(twin.id);
    other = { id: newId('ent'), accountId: twin.accountId, kind: 'transfer', money: twin.money, occurredAt: twin.occurredAt, source: 'sms', rawMessageId: twin.rawMessageId, ...(twin.merchant ? { merchant: twin.merchant } : {}) };
  } else {
    const { isCandidate: _c, ...e } = twin;
    store.deleteEntry(e.id);
    other = e;
  }
  for (const e of asTransfer(entry, other, transferId, entry.categoryId ?? transferCategory(store.categories())?.id)) store.saveEntry(e);
}

/** Adds money moved with a person to Give & take. Returns the note for the entry. */
export function recordGiveTake(settings: AppStorage['settings'], pick: PersonPick, signed: Money): { personId: string; note: string } {
  const r = applyGiveTake(readJson<Person[]>(settings, PEOPLE_KEY, []), pick, signed, () => newId('person'));
  writeJson(settings, PEOPLE_KEY, r.people);
  return { personId: r.person.id, note: giveTakeNote(r.action, r.person.name) };
}

/**
 * Once per install: adds the Internal transfer and Deposit categories, and turns a category the user made for
 * transfers ("Internal Transfer") into a transfer category, so its entries stop counting as spending.
 */
function upgradeTransferCategories(storage: AppStorage): void {
  const store = storage.store;
  const cats = store.categories();
  if (!cats.length) return;
  const theirs = cats.filter((c) => c.id !== TRANSFER_CATEGORY_ID && c.kind !== 'transfer' && looksLikeTransfer(c.name));
  for (const c of theirs) {
    store.saveCategory({ ...c, kind: 'transfer' });
    for (const e of store.entries().filter((x) => x.categoryId === c.id && (x.kind === 'expense' || x.kind === 'income'))) {
      store.deleteEntry(e.id);
      store.saveEntry({ ...e, kind: 'transfer' });
    }
  }
  const builtIn = DEFAULT_CATEGORIES.find((c) => c.id === TRANSFER_CATEGORY_ID)!;
  if (!cats.some((c) => c.id === TRANSFER_CATEGORY_ID) && !theirs.length && !cats.some((c) => c.kind === 'transfer' && c.id !== GIVE_TAKE_CATEGORY_ID)) store.saveCategory(builtIn);
  if (!cats.some((c) => c.id === DEPOSIT_CATEGORY_ID)) store.saveCategory(DEFAULT_CATEGORIES.find((c) => c.id === DEPOSIT_CATEGORY_ID)!);
  if (!cats.some((c) => c.id === GIVE_TAKE_CATEGORY_ID)) store.saveCategory(DEFAULT_CATEGORIES.find((c) => c.id === GIVE_TAKE_CATEGORY_ID)!);
  // Their own transfer category gets the transfer icon, unless they picked one.
  const looks = readJson<Record<string, unknown>>(storage.settings, 'categoryLooks', {});
  const next = { ...looks };
  for (const c of theirs) if (!next[c.id]) next[c.id] = { icon: 'transfer', tone: 'blue' };
  if (theirs.length) writeJson(storage.settings, 'categoryLooks', next);
}

const TRANSFER_UPGRADE = 'transferCategoriesV1';

/** Today's rate between two currencies, from the rates already fetched for gold and net worth. */
export const rateIn = (settings: Settings) => (from: CurrencyCode, to: CurrencyCode) => liveRate(readJson<MetalRates | null>(settings, METAL_RATES_KEY, null), from, to);
export const profilesIn = (settings: Settings, accounts: Account[]) => profilesWithTemplates(accounts, readJson<BankConfigs>(settings, BANK_CONFIG_KEY, {}));

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children, storage: injected }: { children: ReactNode; storage?: AppStorage }) {
  // Opened once per launch. Re-running this on every render would reopen (and on a device,
  // wipe) the database each time a screen updated.
  const [storage] = useState<AppStorage>(() => {
    const s = injected ?? openStorage();
    if (s.settings.get(TRANSFER_UPGRADE) !== '1') {
      upgradeTransferCategories(s);
      if (s.store.categories().length) s.settings.set(TRANSFER_UPGRADE, '1');
    }
    // Card bills paid before Tijori knew them as transfers: waiting for a category, or counted as spending. Fix them on every launch.
    try {
      fixCardPayments({ store: s.store, trackingOn: true, newId });
      // Dollars read as dirhams before Tijori looked at the currency.
      const mine = scopedStore(() => s.store, 'me');
      fixForeignSpends({ store: mine, trackingOn: true, newId, profiles: profilesIn(s.settings, mine.accounts()), rate: rateIn(s.settings) });
    } catch {
      /* never stop the app opening over this */
    }
    return s;
  });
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
  // People this phone follows (cloud sync), and whose money the screens show.
  const [watched] = usePersisted<{ id: string; label: string }[]>(storage.settings, 'cloudWatch', []);
  const [chosenScope, setScope] = usePersisted<Scope>(storage.settings, SCOPE_KEY, 'me');
  const people = useMemo(() => watched.map((w) => ({ tag: personTag(w.id), label: w.label })), [watched]);
  const scope: Scope = chosenScope === 'me' || chosenScope === 'all' || people.some((x) => x.tag === chosenScope) ? chosenScope : 'me';
  setPersonLabels(Object.fromEntries(people.map((x) => [x.tag, x.label])));
  // SMS on this phone are this person's own: the capture never sees accounts kept for someone else.
  const own = useMemo(() => scopedStore(() => storage.store, 'me'), [storage]);
  const view = useMemo(() => scopedStore(() => storage.store, scope), [storage, scope]);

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
      const entries: Entry[] = openingCashMinor ? [{ id: newId('ent'), accountId: cash.id, kind: 'opening', money: { minor: openingCashMinor, currency: cash.currency }, occurredAt: nowLocal(), source: 'manual' }] : [];
      storage.replace({ accounts, categories: DEFAULT_CATEGORIES, rules: [], entries });
      storage.settings.set(ONBOARDED, '1');
      setOnboarded(true);
      setVersion((v) => v + 1);
    },
    [storage],
  );

  const runThroughPipeline = useCallback(
    (sender: string, body: string, at: string): InjectResult => {
      const accounts = own.accounts();
      const configs = readJson<BankConfigs>(storage.settings, BANK_CONFIG_KEY, {});
      // FD messages (bookings, renewals, maturities) update Fixed deposits instead of becoming spends.
      const account = accountForSender(accounts, sender);
      const fd = account ? fdMessageFor(account, configFor(configs, account), body) : null;
      if (account && fd) {
        const r = applyFdMessage(readJson<Deposit[]>(storage.settings, DEPOSITS_KEY, []), fd, account, at, newId);
        writeJson(storage.settings, DEPOSITS_KEY, r.deposits);
        if (r.entry) own.saveEntry(r.entry);
        return { outcome: 'saved', notice: { title: r.title, text: r.text } };
      }
      const raw = { id: newId('raw'), sender, body, receivedAt: at };
      // Built-in bank profiles, a general one for every bank the user added, and messages they taught Tijori.
      const known = new Set(own.candidates().map((c) => c.id));
      const eventsBefore = own.events().length;
      const outcome = processMessage(raw, {
        store: own,
        trackingOn: true,
        newId,
        profiles: profilesWithTemplates(accounts, configs),
        pots: potLinks(accounts, readJson<PotSettings>(storage.settings, POTS_KEY, {})),
        rate: rateIn(storage.settings),
      });
      // A card bill paid: say so, and a tap opens Credit cards.
      const paid = own
        .events()
        .slice(eventsBefore)
        .find((e) => e.type === 'card-payment');
      if (paid && paid.type === 'card-payment') {
        const legs = own.entries().filter((e) => e.transferId === paid.transferId);
        const out = legs.find((e) => e.money.minor < 0) ?? legs[0];
        if (out) {
          const from = accounts.find((a) => a.id === out.accountId);
          const card = accounts.find((a) => a.kind === 'card' && legs.some((e) => e.accountId === a.id));
          const amount = formatMoney({ ...out.money, minor: Math.abs(out.money.minor) });
          return {
            outcome,
            notice: {
              title: `Card bill paid: ${amount}`,
              text: card
                ? `${card.institution}${card.last4 ? ` ••${card.last4}` : ''} paid down${from && from.id !== card.id ? ` from ${from.institution}` : ''}. Not counted as spending.`
                : 'Saved as a transfer, not spending. Tap to add the card.',
              link: '/cards',
            },
          };
        }
      }
      // Keyword rules from Categories ("Auto-assign SMS that mention") pick the suggested category.
      const keywordRules = readJson<CategoryKeywordRule[]>(storage.settings, CATEGORY_RULES_KEY, []);
      if (outcome === 'candidate' && keywordRules.length) {
        for (const c of own.candidates().filter((x) => !known.has(x.id))) {
          const pick = suggestWithRules({ merchant: c.merchant, body, minor: c.money.minor, suggested: c.suggestedCategoryId }, keywordRules, own.categories());
          if (pick === c.suggestedCategoryId) continue;
          own.removeCandidate(c.id);
          own.saveCandidate({ ...c, suggestedCategoryId: pick });
        }
      }
      return { outcome };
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
      const big = candidate ? bigBill(own.entries(), candidate.merchant, candidate.money.minor, candidate.money.currency) : null;
      return candidate ? { ...result, candidate, ...(big ? { big } : {}) } : result;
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
    (candidateId: string, categoryId: string, alwaysUse: boolean, person?: PersonPick) => {
      const store = storage.store;
      const candidate = store.candidates().find((c) => c.id === candidateId);
      if (!candidate) return;
      const lent = categoryId === GIVE_TAKE_CATEGORY_ID && person ? recordGiveTake(storage.settings, person, candidate.money) : null;
      const raw = store.recentMessages().find((m) => m.id === candidate.rawMessageId);
      const account = store.accounts().find((a) => a.id === candidate.accountId);
      const charged = raw && account ? foreignAmount(raw, account, profilesIn(storage.settings, store.accounts())) : null;
      const entry: Entry = {
        id: newId('ent'),
        accountId: candidate.accountId,
        kind: entryKindFor(
          store.categories().find((c) => c.id === categoryId),
          candidate.money.minor,
        ),
        money: candidate.money,
        occurredAt: candidate.occurredAt,
        source: 'sms',
        rawMessageId: candidate.rawMessageId,
        categoryId,
        ...(candidate.merchant ? { merchant: candidate.merchant } : {}),
        ...(charged ? { note: foreignNote(charged) } : {}),
        // Kept with the person, never paired with another account as a transfer.
        ...(lent ? { note: lent.note, transferId: `gt_${lent.personId}_${candidateId}` } : {}),
      };
      store.removeCandidate(candidateId);
      linkTransfer(store, entry);
      if (alwaysUse && candidate.merchant && categoryId !== GIVE_TAKE_CATEGORY_ID) store.addRule(ruleFromChoice(candidate.merchant, categoryId, newId('rule')));
      setCatchup((prev) => (prev ? prev.filter((c) => c.id !== candidateId) : prev));
      bump();
    },
    [bump, storage],
  );

  const addCategory = useCallback(
    (name: string, kind: CategoryKind = 'expense'): Category => {
      const clean = name.trim();
      const same = storage.store.categories().find((c) => c.kind === kind && c.name.toLowerCase() === clean.toLowerCase());
      if (same) {
        // A deleted category with the same name comes back instead of a twin.
        const hidden = readJson<string[]>(storage.settings, HIDDEN_CATEGORIES_KEY, []);
        if (hidden.includes(same.id)) {
          writeJson(
            storage.settings,
            HIDDEN_CATEGORIES_KEY,
            hidden.filter((id) => id !== same.id),
          );
          bump();
        }
        return same;
      }
      const category: Category = { id: newId('cat'), name: clean, kind };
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

  const removeCategory = useCallback(
    (categoryId: string) => {
      // The store has no category delete, so a deleted category is hidden from every list instead.
      if (!isUserMade(categoryId) || storage.store.entries().some((e) => e.categoryId === categoryId)) return;
      const hidden = readJson<string[]>(storage.settings, HIDDEN_CATEGORIES_KEY, []);
      if (!hidden.includes(categoryId)) writeJson(storage.settings, HIDDEN_CATEGORIES_KEY, [...hidden, categoryId]);
      writeJson(storage.settings, CATEGORY_RULES_KEY, dropRule(readJson<CategoryKeywordRule[]>(storage.settings, CATEGORY_RULES_KEY, []), categoryId));
      writeJson(
        storage.settings,
        BUDGETS_KEY,
        readJson<Budget[]>(storage.settings, BUDGETS_KEY, []).filter((b) => b.categoryId !== categoryId),
      );
      bump();
    },
    [bump, storage],
  );

  const saveAccount = useCallback(
    (account: Account) => {
      // A new account made while looking at someone's money is theirs.
      const isNew = !storage.store.accounts().some((a) => a.id === account.id);
      const forThem = isNew && account.profileId === 'me' && scope !== 'me' && scope !== 'all';
      storage.store.saveAccount(forThem ? { ...account, profileId: scope } : account);
      bump();
    },
    [bump, storage, scope],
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

  const replaceEntries = useCallback(
    (removeIds: readonly string[], add: readonly Entry[]) => {
      applyEntryReplacement(storage.store, removeIds, add);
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

  const updateEntry = useCallback(
    (entry: Entry) => {
      const store = storage.store;
      const before = store.entries().find((e) => e.id === entry.id);
      // Moved out of transfers: the twin keeps its own kind but is no longer linked to this one.
      if (before?.transferId && entry.kind !== 'transfer') {
        const twin = store.entries().find((e) => e.transferId === before.transferId && e.id !== entry.id);
        if (twin) {
          const { transferId: _t, ...rest } = twin;
          store.deleteEntry(twin.id);
          store.saveEntry(rest);
        }
        const { transferId: _drop, ...plain } = entry;
        entry = plain;
      }
      // The store has no update: saveEntry is an insert, so swap the old row for the edited one.
      store.deleteEntry(entry.id);
      linkTransfer(store, entry);
      bump();
    },
    [bump, storage],
  );

  const fixTransfers = useCallback(
    (pairs: readonly (readonly [Entry, Entry])[], singles: readonly Entry[]): number => {
      const store = storage.store;
      const categoryId = transferCategory(store.categories())?.id;
      let n = 0;
      for (const [a, b] of pairs) {
        for (const e of asTransfer(a, b, newId('trf'), categoryId)) {
          store.deleteEntry(e.id);
          store.saveEntry(e);
          n++;
        }
      }
      for (const e of singles) {
        store.deleteEntry(e.id);
        store.saveEntry({ ...e, kind: 'transfer' });
        n++;
      }
      bump();
      return n;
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

  const accounts = useMemo(() => view.accounts(), [version, view]);
  const categories = useMemo(() => {
    const hidden = new Set(readJson<string[]>(storage.settings, HIDDEN_CATEGORIES_KEY, []));
    return storage.store.categories().filter((c) => !hidden.has(c.id));
  }, [version]);
  const candidates = useMemo(() => storage.store.candidates(), [version]);
  const events = useMemo(() => storage.store.events(), [version]);
  const netWorthByCurrency = useMemo(() => {
    const entries = view.entries();
    const totals: Partial<Record<CurrencyCode, number>> = {};
    for (const acc of accounts) {
      if (acc.kind === 'card') continue;
      const bal = balanceOf(acc.id, acc.currency, entries, balanceAsOf());
      totals[acc.currency] = (totals[acc.currency] ?? 0) + bal.minor;
    }
    return totals;
  }, [accounts, version]);
  const cardOwedByCurrency = useMemo(() => {
    const entries = view.entries();
    const owed: Partial<Record<CurrencyCode, number>> = {};
    for (const acc of accounts) {
      if (acc.kind !== 'card') continue;
      const bal = balanceOf(acc.id, acc.currency, entries, balanceAsOf());
      owed[acc.currency] = (owed[acc.currency] ?? 0) + Math.max(0, -bal.minor);
    }
    return owed;
  }, [accounts, version]);

  const value: AppStateValue = {
    store: view,
    get rawStore() {
      return storage.store;
    },
    scope,
    setScope,
    people,
    settings: storage.settings,
    signedIn,
    onboarded,
    completeSignIn,
    completeSetup,
    version,
    refresh: bump,
    trackingOn,
    catchup,
    catchupTotal,
    candidates,
    events,
    accounts,
    categories,
    netWorthByCurrency,
    cardOwedByCurrency,
    reset,
    setTracking,
    injectSms,
    confirmCandidate,
    ignoreCandidate,
    addCategory,
    renameCategory,
    removeCategory,
    saveAccount,
    removeAccount,
    addEntry,
    addPastEntry,
    deleteEntry,
    replaceEntries,
    updateEntry,
    fixTransfers,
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
