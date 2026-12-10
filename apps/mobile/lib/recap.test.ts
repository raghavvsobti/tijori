import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { changePct, recapOf, shiftAnchor, spanLabel, spanOf } from './recap';
import type { UpcomingRow } from './upcoming';

const e = (id: string, at: string, minor: number, kind: Entry['kind'] = 'expense', categoryId?: string, currency = 'INR'): Entry =>
  ({ id, accountId: 'a', kind, money: { minor, currency }, occurredAt: at, source: 'manual', ...(categoryId ? { categoryId } : {}) }) as Entry;

describe('spans', () => {
  it('weeks run Monday to Sunday', () => {
    expect(spanOf('week', '2026-12-10')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(spanOf('week', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(spanOf('week', '2026-12-14').from).toBe('2026-12-14');
  });
  it('months are calendar months', () => {
    expect(spanOf('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
  it('moves and names', () => {
    expect(shiftAnchor('month', '2026-03-31', -1)).toBe('2026-02-01');
    expect(spanLabel('day', spanOf('day', '2026-12-09'), '2026-12-10')).toBe('Yesterday');
    expect(spanLabel('week', spanOf('week', '2026-12-10'), '2026-12-10')).toBe('This week');
  });
});

describe('recapOf', () => {
  const entries = [
    e('1', '2026-12-10T09:00', -50000, 'expense', 'food'),
    e('2', '2026-12-10T12:00', -20000, 'expense', 'fuel'),
    e('3', '2026-12-10T13:00', -10000, 'expense', 'food'),
    e('4', '2026-12-09T10:00', -40000, 'expense', 'food'),
    e('5', '2026-12-10T08:00', 900000, 'income'),
    e('6', '2026-12-10T08:00', -100000, 'transfer'),
    e('7', '2026-12-10T08:00', -3000, 'expense', undefined, 'AED'),
  ];
  const up: UpcomingRow[] = [
    { id: 'u1', on: '2026-12-12', name: 'Netflix', tag: 'Bill', meta: '', amountMinor: 64900, currency: 'INR', direction: 'out' },
    { id: 'u2', on: '2027-01-05', name: 'SIP', tag: 'SIP', meta: '', amountMinor: 200000, currency: 'INR', direction: 'out' },
  ];
  it('sums today per currency, leaves transfers out, compares with yesterday', () => {
    const r = recapOf(entries, 'day', '2026-12-10', up, '2026-12-10');
    const inr = r.currencies.find((c) => c.currency === 'INR')!;
    expect(inr.spentMinor).toBe(80000);
    expect(inr.inMinor).toBe(900000);
    expect(inr.prevSpentMinor).toBe(40000);
    expect(inr.count).toBe(3);
    expect(inr.biggest?.id).toBe('1');
    expect(inr.topCategories[0]).toEqual({ categoryId: 'food', minor: 60000 });
    expect(r.currencies.find((c) => c.currency === 'AED')?.spentMinor).toBe(3000);
    expect(r.coming.map((u) => u.id)).toEqual(['u1']);
    expect(changePct(inr.spentMinor, inr.prevSpentMinor)).toBe(100);
  });
  it('a month looks 30 days ahead', () => {
    const r = recapOf(entries, 'month', '2026-12-10', up, '2026-12-10');
    expect(r.coming.map((u) => u.id)).toEqual(['u1', 'u2']);
    expect(r.currencies.find((c) => c.currency === 'INR')!.spentMinor).toBe(120000);
  });
});
