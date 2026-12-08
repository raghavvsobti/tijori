import { describe, expect, it } from 'vitest';
import type { Deposit } from './investments';
import { depositBankCounts, depositBanks, principalOf, viewDeposits } from './deposit-view';

const d = (id: string, bank: string, amountMinor: number, ratePct: number, startOn: string, termMonths: number, kind: 'FD' | 'RD' = 'FD'): Deposit => ({
  id,
  bank,
  kind,
  type: 'Local',
  currency: 'INR',
  amountMinor,
  ratePct,
  startOn,
  termMonths,
  autoRenew: false,
  remindDays: 7,
});
const list = [d('a', 'SBI', 100_000_00, 7, '2026-01-01', 12), d('b', 'HDFC', 50_000_00, 7.5, '2026-06-01', 3), d('c', 'SBI', 5_000_00, 6.8, '2026-02-01', 12, 'RD')];

describe('viewDeposits', () => {
  it('lists banks once, A to Z', () => expect(depositBanks(list)).toEqual(['HDFC', 'SBI']));
  it('counts RD instalments as principal', () => expect(principalOf(list[2]!)).toBe(60_000_00));
  it('sorts by soonest maturity', () => expect(viewDeposits(list, null, 'date').map((x) => x.id)).toEqual(['b', 'a', 'c']));
  it('sorts by amount, biggest first', () => expect(viewDeposits(list, null, 'amount').map((x) => x.id)).toEqual(['a', 'c', 'b']));
  it('sorts by rate, highest first, and reverses', () => {
    expect(viewDeposits(list, null, 'rate').map((x) => x.id)).toEqual(['b', 'a', 'c']);
    expect(viewDeposits(list, null, 'rate', true).map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });
  it('filters by bank', () => expect(viewDeposits(list, 'SBI', 'date').map((x) => x.id)).toEqual(['a', 'c']));
  it('breaks ties by bank name', () => {
    const tie = [d('x', 'SBI', 1, 7, '2026-01-01', 12), d('y', 'Axis', 1, 7, '2026-01-01', 12)];
    expect(viewDeposits(tie, null, 'rate').map((x) => x.id)).toEqual(['y', 'x']);
  });
});

describe('bank names', () => {
  it('treats spelling and spaces alike', () => {
    const l = [d('1', 'Liv', 1, 1, '2026-01-01', 1), d('2', 'LIV ', 1, 1, '2026-01-01', 1), d('3', 'SBI', 1, 1, '2026-01-01', 1)];
    expect(depositBankCounts(l)).toEqual([
      { bank: 'Liv', count: 2 },
      { bank: 'SBI', count: 1 },
    ]);
    expect(viewDeposits(l, 'liv', 'date').map((x) => x.id)).toEqual(['1', '2']);
  });
});
