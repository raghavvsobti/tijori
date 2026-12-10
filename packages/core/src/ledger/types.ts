import type { CurrencyCode, Money } from '../money/money';

/** ISO date "YYYY-MM-DD" in the profile's time zone. */
export type IsoDate = string;
/** ISO date-time "YYYY-MM-DDTHH:mm" in the profile's time zone. */
export type IsoDateTime = string;

/** `pot` is a savings pot inside a bank, such as a Liv Goal account: money moves in and out by transfer and earns interest. */
export type AccountKind = 'bank' | 'card' | 'cash' | 'pot';

export interface Account {
  id: string;
  profileId: string;
  currency: CurrencyCode;
  kind: AccountKind;
  institution: string;
  last4?: string;
  smsSenders: string[];
}

export type EntryKind = 'expense' | 'income' | 'transfer' | 'refund' | 'opening' | 'investment' | 'adjustment';
export type EntrySource = 'sms' | 'shortcut' | 'statement' | 'manual';

export interface Entry {
  id: string;
  accountId: string;
  kind: EntryKind;
  /** Signed: money leaving the account is negative. */
  money: Money;
  occurredAt: IsoDateTime;
  merchant?: string;
  categoryId?: string;
  source: EntrySource;
  transferId?: string;
  rawMessageId?: string;
  note?: string;
}

/** `transfer`: money between the user's own accounts. Entries filed under it never count as spending or earning. */
export type CategoryKind = 'expense' | 'income' | 'investment' | 'transfer';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
}

export interface CategoryRule {
  id: string;
  categoryId: string;
  keywords: string[];
  accountId?: string;
}

export interface RawMessage {
  id: string;
  sender: string;
  body: string;
  receivedAt: IsoDateTime;
}

/** Entries that represent real spending (not transfers, investments, openings or adjustments). */
export const isSpending = (e: Entry): boolean => e.kind === 'expense' && e.money.minor < 0;
export const isEarning = (e: Entry): boolean => e.kind === 'income' && e.money.minor > 0;
export const dayOf = (at: IsoDateTime): IsoDate => at.slice(0, 10);
