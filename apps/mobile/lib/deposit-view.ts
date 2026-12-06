import { depositProgress, type Deposit } from './investments';

export type DepositSort = 'date' | 'amount' | 'rate';

/** What a deposit holds: the FD amount, or all RD instalments. */
export const principalOf = (d: Deposit): number => (d.kind === 'FD' ? d.amountMinor : d.amountMinor * d.termMonths);

/** Banks that hold deposits, A to Z. */
export const depositBanks = (list: readonly Deposit[]): string[] => [...new Set(list.map((d) => d.bank))].sort((a, b) => a.localeCompare(b));

/** Deposits of one bank (or all, for null), sorted. Date: soonest maturity or renewal first.
 *  Amount and rate: biggest first. Reverse flips the order. Ties keep a stable order by bank. */
export function viewDeposits(list: readonly Deposit[], bank: string | null, sort: DepositSort, reverse = false): Deposit[] {
  const key = (d: Deposit): number | string => (sort === 'date' ? depositProgress(d, d.startOn).maturesOn : sort === 'amount' ? -principalOf(d) : -d.ratePct);
  const out = list
    .filter((d) => bank === null || d.bank === bank)
    .map((d, i) => ({ d, i, k: key(d) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.d.bank.localeCompare(b.d.bank) || a.i - b.i))
    .map((x) => x.d);
  return reverse ? out.reverse() : out;
}
