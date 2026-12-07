import { describe, expect, it } from 'vitest';
import { anAccount, anEntry } from '@tijori/test-kit';
import type { Category } from '@tijori/core';
import { amountMatches, groupByMonth, monthLabel, parseQuery, searchEntries, totalsOf } from './search';

const accounts = [anAccount({ id: 'enbd', institution: 'Emirates NBD', last4: '1420' }), anAccount({ id: 'hdfc', institution: 'HDFC', currency: 'INR', last4: '7788' })];
const categories: Category[] = [
  { id: 'groceries', name: 'Groceries', kind: 'expense' },
  { id: 'salary', name: 'Salary', kind: 'income' },
];
const carrefour = anEntry({ id: 'c', accountId: 'enbd', amount: -14230, merchant: 'Carrefour', categoryId: 'groceries', occurredAt: '2026-12-07T13:42' });
const lulu = anEntry({ id: 'l', accountId: 'enbd', amount: -14200, merchant: 'Lulu', categoryId: 'groceries', note: 'party snacks', occurredAt: '2026-11-20T10:00' });
const pay = anEntry({ id: 'p', accountId: 'enbd', amount: 1_500_000, merchant: 'ACME', categoryId: 'salary', occurredAt: '2026-11-28T09:00' });
const rent = anEntry({ id: 'r', accountId: 'hdfc', amount: -2_500_000, currency: 'INR', merchant: 'Landlord', occurredAt: '2026-10-01T09:00' });
const move = anEntry({ id: 't', accountId: 'enbd', kind: 'transfer', amount: -50_000, occurredAt: '2026-12-01T09:00' });
const opening = anEntry({ id: 'o', accountId: 'enbd', kind: 'opening', amount: 100_000, occurredAt: '2026-01-01T09:00' });
const all = [lulu, carrefour, pay, rent, move, opening];
const ids = (q: string, scope: 'all' | 'in' | 'out' = 'all') => searchEntries(all, q, scope, categories, accounts).map((e) => e.id);

describe('parseQuery', () => {
  it('pulls out in/out and amount bounds', () => {
    expect(parseQuery('  Carrefour  out >100 <=200 ')).toEqual({ terms: ['carrefour'], direction: 'out', min: 100, max: 200 });
    expect(parseQuery('')).toEqual({ terms: [] });
    expect(parseQuery('>1,000')).toEqual({ terms: [], min: 1000 });
  });
});

describe('amountMatches', () => {
  it('matches whole numbers on the integer part and decimals exactly', () => {
    expect(amountMatches('142', -14230)).toBe(true);
    expect(amountMatches('142', 14200)).toBe(true);
    expect(amountMatches('142.30', -14230)).toBe(true);
    expect(amountMatches('142.3', -14230)).toBe(true);
    expect(amountMatches('142.', -14230)).toBe(true);
    expect(amountMatches('142.30', -14200)).toBe(false);
    expect(amountMatches('14', -14230)).toBe(false);
    expect(amountMatches('15,000', 1_500_000)).toBe(true);
    expect(amountMatches('abc', 100)).toBe(false);
    expect(amountMatches('1.234', 123)).toBe(false);
  });
});

describe('searchEntries', () => {
  it('returns nothing for an empty query', () => {
    expect(ids('   ')).toEqual([]);
  });
  it('finds by merchant, note, category and account, newest first', () => {
    expect(ids('carre')).toEqual(['c']);
    expect(ids('snacks')).toEqual(['l']);
    expect(ids('groceries')).toEqual(['c', 'l']);
    expect(ids('hdfc')).toEqual(['r']);
    expect(ids('emirates groceries')).toEqual(['c', 'l']);
    expect(ids('salary')).toEqual(['p']);
  });
  it('finds by amount, last 4 and kind, and never shows opening balances', () => {
    expect(ids('142')).toEqual(['c', 'l']);
    expect(ids('142.30')).toEqual(['c']);
    expect(ids('1420')).toEqual(['c', 't', 'p', 'l']);
    expect(ids('transfer')).toEqual(['t']);
    expect(ids('opening')).toEqual([]);
  });
  it('filters by direction from the scope or the query, scope wins', () => {
    expect(ids('in')).toEqual(['p']);
    expect(ids('emirates out')).toEqual(['c', 't', 'l']);
    expect(ids('emirates', 'in')).toEqual(['p']);
    expect(ids('emirates in', 'out')).toEqual(['c', 't', 'l']);
  });
  it('applies amount bounds to the absolute amount', () => {
    expect(ids('>1000')).toEqual(['p', 'r']);
    expect(ids('emirates <500')).toEqual(['c', 'l']);
    expect(ids('<142.30')).toEqual(['l']);
  });
});

describe('totals and months', () => {
  it('sums in and out per currency, without transfers', () => {
    expect(totalsOf([carrefour, lulu, pay, rent, move, anEntry({ amount: 0 })])).toEqual({
      count: 6,
      in: { AED: 1_500_000 },
      out: { AED: 28_430, INR: 2_500_000 },
    });
    expect(totalsOf([])).toEqual({ count: 0, in: {}, out: {} });
  });
  it('groups by month in order', () => {
    expect(monthLabel('2026-12-07T13:42')).toBe('December 2026');
    const g = groupByMonth([carrefour, move, pay, lulu, rent]);
    expect(g.map((x) => [x.month, x.rows.map((e) => e.id)])).toEqual([
      ['December 2026', ['c', 't']],
      ['November 2026', ['p', 'l']],
      ['October 2026', ['r']],
    ]);
  });
});
