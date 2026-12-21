import { canon } from '../cloud/sync';
import type { CurrencyCode, IsoDate, IsoDateTime, MemberId, ShareMap, SplitSpec } from '@tijori/core';

/** SplitMoney data. Groups sync between friends through the cloud, end to end encrypted. Everything also works on one phone. */

/** `direct` is the hidden two-person group behind a bill with one friend outside any group. */
export type GroupKind = 'group' | 'direct';
export type GroupType = 'trip' | 'home' | 'couple' | 'friends' | 'other';

export interface SplitGroup {
  id: string;
  name: string;
  kind: GroupKind;
  type?: GroupType;
  emoji?: string;
  /** Default currency for new bills. */
  currency: CurrencyCode;
  /** Show the fewest payments when settling up. On by default. */
  simplify: boolean;
  /** A trip with dates: card spends between them are offered for this group. */
  startsOn?: IsoDate;
  endsOn?: IsoDate;
  archived?: boolean;
  createdAt: IsoDateTime;
  /** Milliseconds since 1970 of the last change. The newest change wins. */
  updatedAt: number;
  updatedBy?: MemberId;
}

/** A person in a group. With no `userId` they were added by name and can claim this name when they join. */
export interface SplitMember {
  id: MemberId;
  groupId: string;
  name: string;
  userId?: string;
  emoji?: string;
  /** Left the group. Kept so old bills still show their name. */
  removed?: boolean;
  updatedAt: number;
  updatedBy?: MemberId;
}

export type ExpenseSource = 'manual' | 'sms' | 'receipt';

export interface SplitExpense {
  id: string;
  groupId: string;
  title: string;
  currency: CurrencyCode;
  totalMinor: number;
  /** Who paid how much. Adds up to the total. */
  paid: ShareMap;
  /** How it was split, kept for editing. */
  split: SplitSpec;
  /** Who owes how much, worked out when saved. Adds up to the total. */
  shares: ShareMap;
  merchant?: string;
  categoryId?: string;
  at: IsoDateTime;
  note?: string;
  /** The ledger entry (card spend) this bill came from, on the phone of `entryOwner`. */
  entryId?: string;
  entryOwner?: MemberId;
  source?: ExpenseSource;
  createdBy: MemberId;
  updatedAt: number;
  updatedBy?: MemberId;
}

/** Money paid to settle up: `from` gave `to` this much. */
export interface SplitPayment {
  id: string;
  groupId: string;
  currency: CurrencyCode;
  from: MemberId;
  to: MemberId;
  amountMinor: number;
  at: IsoDateTime;
  note?: string;
  entryId?: string;
  entryOwner?: MemberId;
  createdBy: MemberId;
  updatedAt: number;
  updatedBy?: MemberId;
}

/** A friend on this phone. Linked to their member in each group they share with you. */
export interface Friend {
  id: string;
  name: string;
  /** Set once they joined a group with their own sign-in. */
  userId?: string;
  emoji?: string;
  createdAt: IsoDateTime;
}

export const REC_KINDS = ['split_group', 'split_member', 'split_expense', 'split_payment'] as const;
export type RecKind = (typeof REC_KINDS)[number];
export const isRecKind = (k: string): k is RecKind => (REC_KINDS as readonly string[]).includes(k);

/** Everything about one group on this phone. */
export interface GroupData {
  group: SplitGroup;
  members: Record<string, SplitMember>;
  expenses: Record<string, SplitExpense>;
  payments: Record<string, SplitPayment>;
  /** Deleted rows by `kind:id`, with the time of the delete. */
  tombs: Record<string, number>;
  /** Rows changed here and not yet in the cloud, by `kind:id`. */
  dirty: Record<string, true>;
  /** Which member is the person using this phone. Unset after joining until they pick their name. */
  me?: MemberId;
}

export interface SplitState {
  v: 1;
  groups: Record<string, GroupData>;
  friends: Record<string, Friend>;
  /** Which friend each member is, by `groupId:memberId`. */
  links: Record<string, string>;
}

export const emptyState = (): SplitState => ({ v: 1, groups: {}, friends: {}, links: {} });
export const recKey = (kind: RecKind, id: string): string => `${kind}:${id}`;
export const linkKey = (groupId: string, memberId: string): string => `${groupId}:${memberId}`;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string';
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const currency = (x: unknown): x is CurrencyCode => x === 'AED' || x === 'USD' || x === 'INR';
const shareMap = (x: unknown): x is ShareMap => isObj(x) && Object.values(x).every(int);

/** A row from a friend's phone, checked before use. Null when damaged or not for this group. */
export function parseRecord(kind: RecKind, id: string, groupId: string, json: string): SplitGroup | SplitMember | SplitExpense | SplitPayment | null {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObj(o) || o.id !== id || !int(o.updatedAt)) return null;
  if (kind === 'split_group') return id === groupId && str(o.name) && (o.kind === 'group' || o.kind === 'direct') && currency(o.currency) ? (o as unknown as SplitGroup) : null;
  if (o.groupId !== groupId) return null;
  if (kind === 'split_member') return str(o.name) ? (o as unknown as SplitMember) : null;
  if (kind === 'split_expense') return str(o.title) && currency(o.currency) && int(o.totalMinor) && shareMap(o.paid) && shareMap(o.shares) && isObj(o.split) && str(o.at) && str(o.createdBy) ? (o as unknown as SplitExpense) : null;
  return currency(o.currency) && str(o.from) && str(o.to) && int(o.amountMinor) && str(o.at) ? (o as unknown as SplitPayment) : null;
}

/** The record as text, the same on every phone. */
export const recordJson = (rec: SplitGroup | SplitMember | SplitExpense | SplitPayment): string => canon(rec);
