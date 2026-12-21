import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { AutoSplitInput, CurrencyCode, Entry, HabitQuery, Money, SplitHabit } from '@tijori/core';
import { useAppState } from '../app-state';
import { nowLocal } from '../clock';
import { SESSION_KEY, CONFIG_KEY } from '../cloud/cloud';
import type { CloudConfig, CloudSession } from '../cloud/auth';
import { useCloudEnv } from '../cloud/use-cloud';
import { newId } from '../ids';
import { onAnyWrite, usePersisted } from '../persisted';
import { draftFromEntry } from './auto';
import { autoSplitFor, habitFor, type AutoSuggestion } from './memory';
import { emptyState, type SplitExpense, type SplitPayment, type SplitState } from './model';
import * as st from './store';
import { SPLIT_KEY, SplitError, loadSplit, saveSplit, type Ctx, type ExpenseInput, type GroupInput, type GroupPatch, type PaymentInput } from './store';
import { SPLIT_META_KEY, SPLIT_PENDING_KEY, SPLIT_STATUS_KEY, continueJoin as continueJoinNow, ensureMeta, joinByLink as joinNow, makeInvite, syncSplits, type JoinResult, type MetaMap, type SplitSyncStatus } from './sync';
import { activity, entrySplit, friendViews, groupView, groupViews, realSpend, totals, type ActivityItem, type FriendView, type GroupView, type Totals } from './views';

/** What a change returns: ok with its result, or not ok with a plain reason to show. */
export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type SyncState = 'local' | 'syncing' | 'ok' | 'error';

/** Everything the SplitMoney screens need. Read it with useSplit(). */
export interface SplitApi {
  /** You, as shown in new groups. */
  me: { name: string; userId?: string };
  /** Signed in to the cloud: groups sync live and friends can be invited. When false, groups stay on this phone. */
  signedIn: boolean;
  /** Real groups, newest activity first, archived last. One-to-one groups are left out (see friends). */
  groups: GroupView[];
  friends: FriendView[];
  /** What you are owed and owe in all, per currency. */
  totals: Totals;
  /** Newest bills and payments across everything. */
  activity: ActivityItem[];
  /** Groups you joined where you still need to pick your name. */
  needsClaim: GroupView[];
  group: (groupId: string) => GroupView | null;
  groupActivity: (groupId: string) => ActivityItem[];
  friendActivity: (friendId: string) => ActivityItem[];
  expense: (groupId: string, expenseId: string) => SplitExpense | null;
  payment: (groupId: string, paymentId: string) => SplitPayment | null;
  /** The group is in the cloud. False: "On this phone". */
  isOnServer: (groupId: string) => boolean;
  /** Changes not yet in the cloud, in all groups. */
  pending: number;
  syncState: SyncState;
  status: SplitSyncStatus | null;
  /** The last thing that went wrong, in plain words. */
  lastError: string | null;
  clearError: () => void;

  addFriend: (name: string, emoji?: string) => Result<{ friendId: string }>;
  renameFriend: (friendId: string, name: string) => Result;
  addGroup: (input: GroupInput) => Result<{ groupId: string }>;
  updateGroup: (groupId: string, patch: GroupPatch) => Result;
  addMembers: (groupId: string, people: { friendIds?: string[]; names?: string[] }) => Result<{ memberIds: string[] }>;
  removeMember: (groupId: string, memberId: string) => Result;
  addExpense: (input: ExpenseInput) => Result<{ groupId: string; expenseId: string }>;
  editExpense: (groupId: string, expenseId: string, input: Omit<ExpenseInput, 'groupId' | 'friendId'>) => Result;
  deleteExpense: (groupId: string, expenseId: string) => Result;
  settleUp: (input: PaymentInput) => Result<{ groupId: string; paymentId: string }>;
  /** Clears all you and a friend owe in one currency, with one payment per shared group. */
  settleFriend: (friendId: string, currency: CurrencyCode, note?: string) => Result<{ paymentIds: string[] }>;
  deletePayment: (groupId: string, paymentId: string) => Result;
  linkEntry: (groupId: string, expenseId: string, entryId: string | null) => Result;
  /** After joining: pick your name (a member id) or null to join as a new person. */
  claim: (groupId: string, memberId: string | null, name?: string) => Result;
  /** Removes a group from this phone only. */
  forgetGroup: (groupId: string) => Result;

  /** A join link for a group. With friendId, made for that friend's name. Needs sign-in. */
  createInvite: (groupId: string, friendId?: string) => Promise<Result<{ app: string; web: string; message: string }>>;
  /** A join link for one friend, through your one-to-one group with them. */
  inviteFriend: (friendId: string) => Promise<Result<{ app: string; web: string; message: string; groupId: string }>>;
  joinByLink: (text: string) => Promise<Result<{ join: JoinResult }>>;
  /** Finishes a join that waited for sign-in. */
  continueJoin: () => Promise<Result<{ join: JoinResult | null }>>;
  /** A join is waiting for sign-in. */
  joinWaiting: boolean;
  syncNow: () => Promise<void>;

  /** Should this new card spend be split? Null when not. */
  suggestFor: (input: AutoSplitInput, pastMerchants?: readonly (string | undefined)[]) => AutoSuggestion | null;
  /** How you usually split at this shop or category, to fill a new bill. */
  habitFor: (q: HabitQuery) => SplitHabit | null;
  /** A new bill filled from a card spend, linked to it. */
  draftFromEntry: typeof draftFromEntry;
  /** Your real spend for a ledger entry: only your share when it was split. */
  realSpend: (entry: Pick<Entry, 'id' | 'money'>) => Money;
  /** Your share and what friends owe you for a split card spend. Null when not split. */
  entrySplit: (entryId: string) => { spent: Money; lent: Money; groupId: string; expenseId: string } | null;
}

const SplitContext = createContext<SplitApi | null>(null);
const EMPTY = emptyState();
const QUIET_MS = 3000;
const POLL_MS = 30_000;

/** Holds SplitMoney state and keeps groups in sync: on launch, when the app comes back, after each change and every 30 seconds while open. */
export function SplitProvider({ children }: { children: ReactNode }) {
  const env = useCloudEnv();
  const { settings, store, onboarded } = useAppState();
  const [state] = usePersisted<SplitState>(settings, SPLIT_KEY, EMPTY);
  const [meta] = usePersisted<MetaMap>(settings, SPLIT_META_KEY, {});
  const [status] = usePersisted<SplitSyncStatus | null>(settings, SPLIT_STATUS_KEY, null);
  const [session] = usePersisted<CloudSession | null>(settings, SESSION_KEY, null);
  const [config] = usePersisted<CloudConfig | null>(settings, CONFIG_KEY, null);
  const [pendingJoin] = usePersisted<{ link?: string } | null>(settings, SPLIT_PENDING_KEY, null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const signedIn = !!session && !!config;
  const myName = session?.name || settings.get('userName') || 'Me';

  const ctx = useCallback((): Ctx => ({ now: Date.now(), local: nowLocal(), newId, myName, ...(session?.userId ? { userId: session.userId } : {}) }), [myName, session?.userId]);

  const sync = useCallback(async () => {
    if (!signedIn) return;
    setSyncing(true);
    try {
      await syncSplits(env);
    } finally {
      setSyncing(false);
    }
  }, [env, signedIn, setSyncing]);

  const run = useCallback(
    <T extends object>(fn: (s: SplitState, c: Ctx) => { state: SplitState } & T): Result<T> => {
      try {
        const { state: next, ...rest } = fn(loadSplit(settings), ctx());
        saveSplit(settings, next);
        for (const id of Object.keys(next.groups)) ensureMeta(env, id);
        if (lastError) setLastError(null);
        return { ok: true, ...(rest as unknown as T) };
      } catch (e) {
        const error = e instanceof SplitError ? e.message : e instanceof Error ? e.message : String(e);
        setLastError(error);
        return { ok: false, error };
      }
    },
    [settings, ctx, env, lastError, setLastError],
  );
  const runAsync = useCallback(
    async <T extends object>(fn: () => Promise<T>): Promise<Result<T>> => {
      try {
        const out = await fn();
        if (lastError) setLastError(null);
        return { ok: true, ...out };
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        setLastError(error);
        return { ok: false, error };
      }
    },
    [lastError, setLastError],
  );

  // Sync: on launch, when the app comes back, a few seconds after a change, and every 30 seconds while open.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!onboarded || !signedIn) return undefined;
    void sync();
    if (pendingJoin?.link) void continueJoinNow(env).catch(() => undefined);
    const sub = AppState.addEventListener('change', (a) => {
      if (a === 'active') void sync();
    });
    const off = onAnyWrite((key) => {
      if (key !== SPLIT_KEY) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void sync(), QUIET_MS);
    });
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void sync();
    }, POLL_MS);
    return () => {
      sub.remove();
      off();
      clearInterval(poll);
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarded, signedIn, env]);

  const api = useMemo<SplitApi>(() => {
    const friends = friendViews(state);
    const all = groupViews(state, true);
    const pending = all.reduce((a, g) => a + g.pending, 0);
    const cats = new Map(store.categories().map((c) => [c.id, c.name]));
    const catName = (id: string) => cats.get(id) ?? id;
    const syncState: SyncState = !signedIn ? 'local' : syncing ? 'syncing' : status && !status.ok ? 'error' : 'ok';
    return {
      me: { name: myName, ...(session?.userId ? { userId: session.userId } : {}) },
      signedIn,
      groups: all.filter((g) => g.kind === 'group'),
      friends,
      totals: totals(friends),
      activity: activity(state, { limit: 100 }),
      needsClaim: all.filter((g) => g.needsClaim),
      group: (id) => groupView(state, id),
      groupActivity: (groupId) => activity(state, { groupId }),
      friendActivity: (friendId) => activity(state, { friendId }),
      expense: (g, id) => state.groups[g]?.expenses[id] ?? null,
      payment: (g, id) => state.groups[g]?.payments[id] ?? null,
      isOnServer: (id) => !!meta[id]?.onServer,
      pending,
      syncState,
      status,
      lastError,
      clearError: () => setLastError(null),

      addFriend: (name, emoji) => run((s) => st.addFriend(s, ctx(), name, emoji)),
      renameFriend: (id, name) => run((s) => ({ state: st.renameFriend(s, id, name) })),
      addGroup: (input) => run((s, c) => st.createGroup(s, c, input)),
      updateGroup: (id, patch) => run((s, c) => ({ state: st.updateGroup(s, c, id, patch) })),
      addMembers: (id, people) => run((s, c) => st.addMembers(s, c, id, people)),
      removeMember: (id, m) => run((s, c) => ({ state: st.removeMember(s, c, id, m) })),
      addExpense: (input) => run((s, c) => st.addExpense(s, c, input)),
      editExpense: (g, id, input) => run((s, c) => ({ state: st.editExpense(s, c, g, id, input) })),
      deleteExpense: (g, id) => run((s, c) => ({ state: st.deleteExpense(s, c, g, id) })),
      settleUp: (input) => run((s, c) => st.settleUp(s, c, input)),
      settleFriend: (f, cur, note) => run((s, c) => st.settleFriend(s, c, f, cur, note)),
      deletePayment: (g, id) => run((s, c) => ({ state: st.deletePayment(s, c, g, id) })),
      linkEntry: (g, id, entryId) => run((s, c) => ({ state: st.linkEntry(s, c, g, id, entryId) })),
      claim: (g, m, name) => run((s, c) => ({ state: st.claimMember(s, c, g, m, name) })),
      forgetGroup: (g) => run((s) => ({ state: st.forgetGroup(s, g) })),

      createInvite: (groupId, friendId) => runAsync(() => makeInvite(env, groupId, friendId ? { friendId } : {})),
      inviteFriend: (friendId) =>
        runAsync(async () => {
          const s = loadSplit(settings);
          const made = st.directGroup(s, ctx(), friendId, (all[0]?.currency ?? 'AED') as CurrencyCode);
          if (made.state !== s) {
            saveSplit(settings, made.state);
            ensureMeta(env, made.groupId);
          }
          const link = await makeInvite(env, made.groupId, { friendId, groupName: `Bills with ${myName}` });
          return { ...link, groupId: made.groupId };
        }),
      joinByLink: (text) => runAsync(async () => ({ join: await joinNow(env, text) })),
      continueJoin: () => runAsync(async () => ({ join: await continueJoinNow(env) })),
      joinWaiting: !!pendingJoin?.link,
      syncNow: sync,

      suggestFor: (input, past) => autoSplitFor(state, input, { categoryName: catName, ...(past ? { pastMerchants: past } : {}) }),
      habitFor: (q) => habitFor(state, q, catName),
      draftFromEntry,
      realSpend: (entry) => realSpend(state, entry),
      entrySplit: (entryId) => entrySplit(state, entryId),
    };
  }, [state, meta, status, session, signedIn, syncing, lastError, pendingJoin, myName, store, run, runAsync, ctx, env, settings, sync, setLastError]);

  return <SplitContext.Provider value={api}>{children}</SplitContext.Provider>;
}

/** SplitMoney state and actions. Use inside SplitProvider (mounted in the app layout). */
export function useSplit(): SplitApi {
  const v = useContext(SplitContext);
  if (!v) throw new Error('useSplit needs SplitProvider around the app.');
  return v;
}
