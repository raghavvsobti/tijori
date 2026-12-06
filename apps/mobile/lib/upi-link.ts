import { UPI_SENDERS, type Account } from '@tijori/core';

/** The account UPI apps pay from: the one holding the UPI sender IDs. */
export const upiAccount = (accounts: readonly Account[]): Account | undefined => accounts.find((a) => a.smsSenders.some((s) => UPI_SENDERS.includes(s)));

/** Accounts to save so UPI notifications land on `targetId` (or nowhere, for null): the UPI sender
 *  IDs move off every other account and onto that one. Only accounts that change are returned. */
export function linkUpi(accounts: readonly Account[], targetId: string | null): Account[] {
  return accounts.flatMap((a) => {
    const own = a.smsSenders.filter((s) => !UPI_SENDERS.includes(s));
    const next = a.id === targetId ? [...own, ...UPI_SENDERS] : own;
    return next.join('|') === a.smsSenders.join('|') ? [] : [{ ...a, smsSenders: next }];
  });
}

/** Where UPI payments go when the user hasn't picked: the first INR bank, else the first bank. */
export const firstUpiTarget = (accounts: readonly Account[]): Account | undefined =>
  accounts.find((a) => a.kind !== 'cash' && a.currency === 'INR') ?? undefined;
