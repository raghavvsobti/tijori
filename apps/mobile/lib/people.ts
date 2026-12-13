import type { Account, Entry } from '@tijori/core';
import type { CaptureStore } from '@tijori/capture';

/** Accounts of another person this phone watches carry this in front of the watched Tijori's id, in place of 'me'. */
export const PERSON_PREFIX = 'w:';
export const personTag = (vaultId: string): string => `${PERSON_PREFIX}${vaultId}`;
export const isPersonAccount = (a: Pick<Account, 'profileId'>): boolean => a.profileId.startsWith(PERSON_PREFIX);

/** Whose money the screens show: only yours, one watched person's (their tag), or everyone's. */
export type Scope = 'me' | 'all' | string;
export const SCOPE_KEY = 'personScope';

/** Each watched person's name, by tag. Kept here so plain helpers like accountLabel can read it. */
let labels: Record<string, string> = {};
export function setPersonLabels(next: Record<string, string>): void {
  labels = next;
}
export const personLabel = (profileId: string): string | undefined => labels[profileId];

/** True when this account belongs in the chosen scope. */
export function inScope(a: Pick<Account, 'profileId'>, scope: Scope): boolean {
  if (scope === 'all') return true;
  if (scope === 'me') return !isPersonAccount(a);
  return a.profileId === scope;
}

/** The ledger as one scope sees it. Reading accounts and entries is narrowed; everything else, writes included, goes straight to the store.
 *  Pass a function when the store can be swapped for a new one (a restore, joining a family): the view then always reads the current one. */
export function scopedStore(source: CaptureStore | (() => CaptureStore), scope: Scope): CaptureStore {
  const now = typeof source === 'function' ? source : () => source;
  const accounts = (): Account[] => {
    const all = now().accounts();
    return scope === 'all' ? all : all.filter((a) => inScope(a, scope));
  };
  const entries = (): Entry[] => {
    const s = now();
    if (scope === 'all') return s.entries();
    const hide = new Set(
      s
        .accounts()
        .filter((a) => !inScope(a, scope))
        .map((a) => a.id),
    );
    return hide.size ? s.entries().filter((e) => !hide.has(e.accountId)) : s.entries();
  };
  return {
    accounts,
    entries,
    categories: () => now().categories(),
    rules: () => now().rules(),
    recentMessages: () => now().recentMessages(),
    candidates: () => now().candidates(),
    events: () => now().events(),
    saveAccount: (a) => now().saveAccount(a),
    saveCategory: (c) => now().saveCategory(c),
    removeAccount: (id) => now().removeAccount(id),
    saveMessage: (m) => now().saveMessage(m),
    saveEntry: (e) => now().saveEntry(e),
    deleteEntry: (id) => now().deleteEntry(id),
    saveCandidate: (c) => now().saveCandidate(c),
    removeCandidate: (id) => now().removeCandidate(id),
    addRule: (r) => now().addRule(r),
    log: (e) => now().log(e),
  };
}
