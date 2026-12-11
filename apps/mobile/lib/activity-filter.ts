import type { Account, AccountKind } from '@tijori/core';
import { accountLabel } from './present';

/** 'all', a whole kind like 'kind:card', or one account like 'acc:<id>'. */
export type SourceFilter = 'all' | `kind:${AccountKind}` | `acc:${string}`;

export interface SourceChip {
  key: SourceFilter;
  label: string;
}

const KIND_LABEL: Record<AccountKind, string> = { bank: 'All banks', card: 'All cards', cash: 'Cash', pot: 'All pots' };
const ORDER: AccountKind[] = ['bank', 'card', 'cash', 'pot'];

/**
 * The chips above Activity: All, then each kind that has two or more accounts, then every account,
 * banks first, then cards, cash and pots. A kind with one account needs no group chip: its own chip does the job.
 */
export function sourceChips(accounts: readonly Account[]): SourceChip[] {
  const out: SourceChip[] = [{ key: 'all', label: 'All' }];
  for (const k of ORDER) if (accounts.filter((a) => a.kind === k).length > 1) out.push({ key: `kind:${k}`, label: KIND_LABEL[k] });
  const sorted = [...accounts].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || accountLabel(a).localeCompare(accountLabel(b)));
  for (const a of sorted) out.push({ key: `acc:${a.id}`, label: accountLabel(a) });
  return out;
}

/** Whether an entry on this account passes the chosen chip. Entries on an account that no longer exists show only under All. */
export function passes(filter: SourceFilter, accountId: string, accounts: readonly Account[]): boolean {
  if (filter === 'all') return true;
  if (filter.startsWith('acc:')) return filter.slice(4) === accountId;
  return accounts.find((a) => a.id === accountId)?.kind === filter.slice(5);
}
