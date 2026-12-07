import { depositProgress, type Deposit } from './investments';

export type DepositSort = 'date' | 'amount' | 'rate';

/** What a deposit holds: the FD amount, or all RD instalments. */
export const principalOf = (d: Deposit): number => (d.kind === 'FD' ? d.amountMinor : d.amountMinor * d.termMonths);

/** "Liv ", "LIV" and "liv" are one bank. */
export const bankKey = (bank: string): string => bank.trim().toLowerCase().replace(/\s+/g, ' ');

/** Banks that hold deposits, A to Z, each once (spelled as first seen), with how many deposits. */
export function depositBankCounts(list: readonly Deposit[]): { bank: string; count: number }[] {
  const m = new Map<string, { bank: string; count: number }>();
  for (const d of list) {
    const k = bankKey(d.bank);
    const e = m.get(k);
    if (e) e.count++;
    else m.set(k, { bank: d.bank.trim(), count: 1 });
  }
  return [...m.values()].sort((a, b) => a.bank.localeCompare(b.bank));
}

export const depositBanks = (list: readonly Deposit[]): string[] => depositBankCounts(list).map((b) => b.bank);

/** Deposits of one bank (or all, for null), sorted. Date: soonest maturity or renewal first.
 *  Amount and rate: biggest first. Reverse flips the order. Ties keep a stable order by bank. */
export function viewDeposits(list: readonly Deposit[], bank: string | null, sort: DepositSort, reverse = false): Deposit[] {
  const key = (d: Deposit): number | string => (sort === 'date' ? depositProgress(d, d.startOn).maturesOn : sort === 'amount' ? -principalOf(d) : -d.ratePct);
  const out = list
    .filter((d) => bank === null || bankKey(d.bank) === bankKey(bank))
    .map((d, i) => ({ d, i, k: key(d) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.d.bank.localeCompare(b.d.bank) || a.i - b.i))
    .map((x) => x.d);
  return reverse ? out.reverse() : out;
}
