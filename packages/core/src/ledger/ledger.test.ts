import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { money } from '../money/money';
import { balanceOf, checkBalance, makeTransfer, pairRefund } from './ledger';

describe('balanceOf', () => {
  it('derives the balance from entries up to the as-of time', () => {
    const entries = [
      anEntry({ accountId: 'a', kind: 'opening', amount: 1_000_000, occurredAt: '2026-11-01T00:00' }),
      anEntry({ accountId: 'a', amount: -9_500, occurredAt: '2026-11-27T14:05' }),
      anEntry({ accountId: 'a', amount: -5_000, occurredAt: '2026-11-28T09:00' }),
      anEntry({ accountId: 'b', amount: -99_999 }),
    ];
    expect(balanceOf('a', 'AED', entries, '2026-11-27T23:59')).toEqual(money(990_500, 'AED'));
  });
});

describe('checkBalance (SMS balance vs app balance)', () => {
  it('reports a match within 0.01', () => {
    expect(checkBalance(money(926_500, 'AED'), money(926_500, 'AED'))).toEqual({ status: 'match', gap: money(0, 'AED') });
  });

  it('reports drift with the signed gap (Chase: SMS $2,127.60, app $2,140.00)', () => {
    expect(checkBalance(money(214_000, 'USD'), money(212_760, 'USD'))).toEqual({ status: 'drift', gap: money(-1_240, 'USD') });
  });
});

describe('makeTransfer', () => {
  it('moves own money as two linked legs that are not spending', () => {
    const t = makeTransfer({ id: 't1', fromAccountId: 'enbd', toAccountId: 'cash', amount: money(50_000, 'AED'), at: '2026-11-25T13:15' });
    expect(t.from.money).toEqual(money(-50_000, 'AED'));
    expect(t.to.money).toEqual(money(50_000, 'AED'));
    expect(t.from.kind).toBe('transfer');
    expect(t.to.transferId).toBe('t1');
  });

  it('converts across currencies only with an explicit rate (AED 2,000 at 22.85 = Rs 45,700)', () => {
    const t = makeTransfer({ id: 't2', fromAccountId: 'enbd', toAccountId: 'hdfc', amount: money(200_000, 'AED'), at: '2026-11-26T10:00', to: { currency: 'INR', fxRate: 22.85 } });
    expect(t.to.money).toEqual(money(4_570_000, 'INR'));
    expect(t.fxRate).toBe(22.85);
  });
});

describe('pairRefund', () => {
  const order = anEntry({ id: 'noon-order', merchant: 'NOON.COM', amount: -8_900, occurredAt: '2026-11-22T10:00' });

  it('pairs a refund with the original purchase from the same merchant within 60 days', () => {
    const refund = anEntry({ merchant: 'NOON.COM', amount: 8_900, kind: 'refund', occurredAt: '2026-11-26T11:40' });
    expect(pairRefund(refund, [order])?.id).toBe('noon-order');
  });

  it('does not pair a refund larger than the purchase', () => {
    const refund = anEntry({ merchant: 'NOON.COM', amount: 9_900, kind: 'refund', occurredAt: '2026-11-26T11:40' });
    expect(pairRefund(refund, [order])).toBeNull();
  });

  it('does not pair after 60 days', () => {
    const refund = anEntry({ merchant: 'NOON.COM', amount: 8_900, kind: 'refund', occurredAt: '2027-02-01T11:40' });
    expect(pairRefund(refund, [order])).toBeNull();
  });
});
