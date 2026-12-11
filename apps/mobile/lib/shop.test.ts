import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { bigBill, matchShops, recentShops, shopStats } from './shop';

const e = (id: string, day: string, minor: number, merchant: string | undefined, extra: Partial<Entry> = {}): Entry =>
  ({ id, kind: 'expense', categoryId: 'groceries', merchant, money: { minor: -minor, currency: 'AED' }, occurredAt: `${day}T10:00:00`, accountId: 'bank', ...extra }) as unknown as Entry;

describe('shopStats', () => {
  const all = [
    e('a', '2026-12-11', 30000, 'CARREFOUR'),
    e('b', '2026-12-03', 10000, 'Carrefour '),
    e('c', '2026-11-20', 14000, 'carrefour'),
    e('d', '2026-12-04', 999, 'ENOC'),
    e('x', '2026-12-05', 5000, 'CARREFOUR', { money: { minor: -5000, currency: 'INR' } } as Partial<Entry>),
  ];
  it('counts the month and finds the usual bill', () => {
    expect(shopStats(all, all[0]!)).toEqual({ monthCount: 2, monthMinor: 40000, allCount: 3, usualMinor: 12000, times: 2.5 });
  });
  it('stays quiet about a bill that is close to usual', () => {
    expect(shopStats(all, all[2]!)!.times).toBeNull();
  });
  it('is null for a lone shop, no name, or a transfer', () => {
    expect(shopStats(all, all[3]!)).toBeNull();
    expect(shopStats(all, e('n', '2026-12-01', 5, undefined))).toBeNull();
    expect(shopStats(all, e('t', '2026-12-01', 5, 'CARREFOUR', { kind: 'transfer' } as Partial<Entry>))).toBeNull();
  });
});

describe('recentShops', () => {
  it('lists each shop once, newest first, with its last category and account', () => {
    const list = recentShops([
      e('a', '2026-12-01', 1, 'Enoc', { categoryId: 'fuel' }),
      e('b', '2026-12-09', 1, 'Carrefour'),
      e('c', '2026-12-10', 1, 'ENOC', { categoryId: 'transport', accountId: 'card' }),
      e('d', '2026-12-11', 1, undefined),
      e('i', '2026-12-11', 1, 'Salary', { kind: 'income' } as Partial<Entry>),
    ]);
    expect(list).toEqual([
      { merchant: 'ENOC', categoryId: 'transport', accountId: 'card' },
      { merchant: 'Carrefour', categoryId: 'groceries', accountId: 'bank' },
    ]);
    expect(recentShops([e('a', '2026-12-01', 1, 'A'), e('b', '2026-12-02', 1, 'B')], 1)).toHaveLength(1);
  });
  it('narrows as you type and drops an exact match', () => {
    const shops = [
      { merchant: 'Carrefour', accountId: 'a' },
      { merchant: 'Careem', accountId: 'a' },
      { merchant: 'ENOC', accountId: 'a' },
    ];
    expect(matchShops(shops, '')).toHaveLength(3);
    expect(matchShops(shops, 'car').map((s) => s.merchant)).toEqual(['Carrefour', 'Careem']);
    expect(matchShops(shops, 'enoc')).toEqual([]);
  });
});

describe('bigBill', () => {
  const past = [e('a', '2026-12-01', 10000, 'Carrefour'), e('b', '2026-12-02', 14000, 'CARREFOUR'), e('c', '2026-12-02', 500, 'ENOC')];
  it('flags a bill at least twice the usual', () => {
    expect(bigBill(past, 'carrefour', -30000, 'AED')).toEqual({ usualMinor: 12000, times: 2.5 });
  });
  it('stays quiet otherwise', () => {
    expect(bigBill(past, 'carrefour', -20000, 'AED')).toBeNull();
    expect(bigBill(past, 'ENOC', -90000, 'AED')).toBeNull();
    expect(bigBill(past, 'carrefour', 30000, 'AED')).toBeNull();
    expect(bigBill(past, 'carrefour', -30000, 'INR')).toBeNull();
    expect(bigBill(past, undefined, -30000, 'AED')).toBeNull();
  });
});
