import { describe, expect, it } from 'vitest';
import { money, negate } from '../money/money';
import { categoryBreakdown } from '../insights/insights';
import { ruleFromChoice } from '../rules/rules';
import { findEchoSource } from '../sms/dedupe';
import { holdingValue } from '../wealth/invest';
import { auditStatement } from './audit';
import { DEFAULT_CATEGORIES } from './categories';
import { balancesAfter, pairRefund } from './ledger';
import { asTransfer, findTransferFixes, minutesApart, transferCategory } from './transfers';
import type { Category, Entry, RawMessage } from './types';

const e = (id: string, accountId: string, minor: number, occurredAt: string, over: Partial<Entry> = {}): Entry => ({
  id,
  accountId,
  kind: minor < 0 ? 'expense' : 'income',
  money: { minor, currency: 'AED' },
  occurredAt,
  source: 'sms',
  ...over,
});

describe('transfer helpers', () => {
  it('files transfers under the built-in category, else any transfer-kind one, else none', () => {
    expect(transferCategory(DEFAULT_CATEGORIES)?.id).toBe('own-transfer');
    const custom: Category = { id: 'mine', name: 'Mine', kind: 'transfer' };
    expect(transferCategory([custom])?.id).toBe('mine');
    expect(transferCategory([])).toBeUndefined();
  });

  it('measures minutes between times with or without seconds', () => {
    expect(minutesApart('2026-12-10T22:26', '2026-12-10T22:28')).toBe(2);
    expect(minutesApart('2026-12-10T22:26:00', '2026-12-10T22:25:00')).toBe(1);
  });

  it('marks a lone entry as a transfer without a link or category', () => {
    const [only, none] = asTransfer(e('a', 'x', -100, '2026-12-10T10:00'), undefined, 't1');
    expect(only).toMatchObject({ kind: 'transfer' });
    expect(only?.transferId).toBeUndefined();
    expect(only?.categoryId).toBeUndefined();
    expect(none).toBeUndefined();
  });

  it('leaves alone two unlinked legs that already count as transfers', () => {
    const out = e('a', 'x', -500, '2026-12-10T10:00', { kind: 'transfer' });
    const into = e('b', 'y', 500, '2026-12-10T10:01', { kind: 'transfer' });
    expect(findTransferFixes([out, into], DEFAULT_CATEGORIES).pairs).toEqual([]);
  });

  it('does not pair a plain spend and a plain income more than a day apart', () => {
    const out = e('a', 'x', -500, '2026-12-01T10:00');
    const into = e('b', 'y', 500, '2026-12-03T10:00');
    expect(findTransferFixes([out, into], DEFAULT_CATEGORIES, 10 * 24 * 60).pairs).toEqual([]);
    const close = e('c', 'y', 500, '2026-12-01T20:00');
    expect(findTransferFixes([out, close], DEFAULT_CATEGORIES).pairs).toHaveLength(1);
  });
});

describe('echo detection', () => {
  const msg = (id: string, sender: string, body: string, receivedAt: string): RawMessage => ({ id, sender, body, receivedAt }) as RawMessage;
  const first = msg('m1', 'LIVBANK', 'Fund Transfer of AED 2,000.00 through Liv app', '2026-12-10T22:26');
  const known = (raw: RawMessage) => [{ accountId: 'liv', amountMinor: -200000, raw }];

  it('treats a differently worded message from the same bank as the same payment', () => {
    const second = msg('m2', 'LIVBANK', 'AED 2,000.00 has been debited from your account', '2026-12-10T22:27');
    expect(findEchoSource(second, 'liv', -200000, known(first))).toBe('m1');
  });

  it('keeps apart an identical resend, a late message, the same wording and two different balances', () => {
    expect(findEchoSource({ ...first, id: 'm9' }, 'liv', -200000, known(first))).toBeUndefined();
    const late = msg('m3', 'LIVBANK', 'AED 2,000.00 has been debited from your account', '2026-12-10T22:40');
    expect(findEchoSource(late, 'liv', -200000, known(first))).toBeUndefined();
    const sameWords = msg('m4', 'LIVBANK', 'Fund Transfer of AED 2,000.00 through Liv app ', '2026-12-10T22:27');
    expect(findEchoSource({ ...sameWords, body: 'Fund Transfer of AED 3,000.00 through Liv app' }, 'liv', -200000, known(first))).toBeUndefined();
    const a = msg('m5', 'LIVBANK', 'Debited AED 2,000.00. Balance AED 500.00', '2026-12-10T22:26');
    const b = msg('m6', 'LIVBANK', 'AED 2,000.00 spent from card. Available balance AED 900.00', '2026-12-10T22:27');
    expect(findEchoSource(b, 'liv', -200000, known(a))).toBeUndefined();
  });
});

describe('ledger and money edges', () => {
  it('numbers each entry with its account balance, same-minute entries in saved order', () => {
    const list = [e('a', 'x', 1000, '2026-12-10T10:00'), e('b', 'x', -300, '2026-12-10T10:00'), e('c', 'y', 50, '2026-12-09T10:00')];
    const bal = balancesAfter(list);
    expect(bal.get('b')?.minor).toBe(700);
    expect(bal.get('c')?.minor).toBe(50);
  });

  it('finds no refund target when nothing fits', () => {
    const buy = e('p', 'x', -5000, '2026-12-01T10:00', { merchant: 'NOON' });
    const refund = (over: Partial<Entry>) => e('r', 'x', 6000, '2026-12-05T10:00', { merchant: 'NOON', kind: 'refund', ...over });
    expect(pairRefund(refund({}), [buy])).toBeNull();
    expect(pairRefund(refund({ money: { minor: 100, currency: 'USD' } }), [buy])).toBeNull();
    expect(pairRefund(refund({ money: { minor: 500, currency: 'AED' }, occurredAt: '2026-11-01T10:00' }), [buy])).toBeNull();
    expect(pairRefund(refund({ money: { minor: 500, currency: 'AED' }, occurredAt: '2027-03-01T10:00' }), [buy])).toBeNull();
    expect(pairRefund(refund({ money: { minor: 500, currency: 'AED' }, merchant: undefined as unknown as string }), [buy])).toBeNull();
  });

  it('negates zero to zero', () => {
    expect(negate(money(0, 'AED')).minor).toBe(0);
  });

  it('keeps the whole merchant when every word is noise or short', () => {
    expect(ruleFromChoice('Pos At', 'cat', 'r1').keywords).toEqual(['POS AT']);
    expect(ruleFromChoice('Pos Carrefour', 'cat', 'r2').keywords).toEqual(['CARREFOUR']);
  });

  it('reports zero gain percent when nothing was invested', () => {
    expect(holdingValue({ units: 2, invested: money(0, 'AED') }, money(500, 'AED')).gainPct).toBe(0);
  });

  it('groups spending with no category and returns nothing when there is none', () => {
    const period = { from: '2026-12-01', to: '2026-12-31' };
    expect(categoryBreakdown([], 'AED', period)).toEqual([]);
    const rows = categoryBreakdown([e('a', 'x', -1000, '2026-12-02T10:00')], 'AED', period);
    expect(rows[0]).toMatchObject({ categoryId: 'uncategorized' });
  });

  it('audits an empty statement and a line with no words', () => {
    expect(auditStatement([], []).matchedPct).toBe(100);
    const res = auditStatement([{ id: 'l1', date: '2026-12-02', amount: money(-900, 'AED'), description: '' }], [e('a', 'x', -1000, '2026-12-02T10:00', { merchant: 'X' })]);
    expect(res.missingInApp).toHaveLength(1);
  });
});
