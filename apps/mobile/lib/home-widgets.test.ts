import { describe, expect, it } from 'vitest';
import { money, type Account, type Entry } from '@tijori/core';
import { mainCurrency, widgetData } from './home-widgets';

const bank: Account = { id: 'b', name: 'ENBD', institution: 'Emirates NBD', kind: 'bank', currency: 'AED', smsSenders: [] } as unknown as Account;
const card: Account = { id: 'c', name: 'noon', institution: 'noon', kind: 'card', currency: 'AED', last4: '2119', smsSenders: [] } as unknown as Account;
const e = (id: string, accountId: string, minor: number, at: string, kind: Entry['kind'] = 'expense'): Entry => ({ id, accountId, kind, money: money(minor, 'AED'), occurredAt: at, source: 'manual' }) as Entry;

describe('widgetData', () => {
  it('picks the currency most accounts use', () => {
    expect(mainCurrency([bank, card])).toBe('AED');
    expect(mainCurrency([])).toBe('AED');
  });
  it('shows today’s spend, safe to spend, the cards and the rates', () => {
    const d = widgetData({
      accounts: [bank, card],
      entries: [e('1', 'b', -5000, '2026-12-11T09:00'), e('2', 'c', -2500, '2026-12-11T12:00'), e('3', 'b', -9900, '2026-12-10T12:00'), e('4', 'c', -100000, '2026-12-01T12:00')],
      budgets: [{ id: 'x', categoryId: 'food', limitMinor: 310000, currency: 'AED' } as never],
      bills: [],
      cards: { c: { limitMinor: 500000, dueDay: 20 } },
      rates: { at: '', usdPerOz: { Gold: 3110.34768, Silver: 31.1034768 }, fx: { AED: 3.6725, INR: 88 } },
      colors: { c: '#FEEE00' },
      now: new Date(2026, 11, 11, 17, 5),
      asOf: '2026-12-11T17:05:59',
    });
    expect(d.at).toBe('17:05');
    expect(d.today).toMatchObject({ spent: 'AED 75.00', count: 2 });
    expect(d.cards).toMatchObject({ owed: 'AED 1,025.00', available: 'AED 3,975.00', hasLimit: true, due: '20 Dec' });
    expect(d.cards.list).toEqual([{ name: 'noon ••2119', owed: 'AED 1,025.00', available: 'AED 3,975.00', color: '#FEEE00' }]);
    expect(d.rates.aedInr).toBe('1 AED = Rs 23.96');
    expect(d.rates.goldDubai).toBe('AED 3,672.50');
  });
  it('leaves out what it cannot know', () => {
    const d = widgetData({ accounts: [bank], entries: [], budgets: [], bills: [], cards: {}, rates: null, now: new Date(2026, 11, 11), asOf: '2026-12-11T00:00:59' });
    expect(d.today.safe).toBeUndefined();
    expect(d.cards).toMatchObject({ hasLimit: false, list: [] });
    expect(d.rates).toEqual({});
  });
});
