import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Entry } from '@tijori/core';
import { ask, askExamples, periodOf } from './ask';

const TODAY = '2026-12-14'; // a Monday
const e = (id: string, day: string, minor: number, merchant: string, categoryId?: string, kind: Entry['kind'] = 'expense'): Entry => ({
  id,
  accountId: 'a',
  kind,
  money: { minor, currency: 'AED' },
  occurredAt: `${day}T10:00`,
  source: 'manual',
  merchant,
  ...(categoryId ? { categoryId } : {}),
});
const ENTRIES = [
  e('1', '2026-12-13', -8650, 'CARREFOUR', 'groceries'),
  e('2', '2026-12-12', -31000, 'ENOC 1042', 'fuel'),
  e('3', '2026-12-11', -4200, 'STARBUCKS MOE', 'dining'),
  e('4', '2026-12-07', -5500, 'STARBUCKS MOE', 'dining'),
  e('5', '2026-12-01', 1500000, 'ACME LLC', 'salary', 'income'),
  e('6', '2026-11-25', -22000, 'CARREFOUR', 'groceries'),
  e('7', '2026-11-10', -30000, 'ENOC 1042', 'fuel'),
  e('8', '2025-12-20', -9900, 'CARREFOUR', 'groceries'),
  { ...e('9', '2026-12-10', -50000, 'Own account'), kind: 'transfer' } as Entry,
];
const run = (q: string) => ask(q, ENTRIES, DEFAULT_CATEGORIES, TODAY);

describe('periods', () => {
  it('reads the dates a question names', () => {
    const p = (q: string) => {
      const r = periodOf(` ${q} `, TODAY);
      return `${r.from}..${r.to}`;
    };
    expect(p('today')).toBe('2026-12-14..2026-12-14');
    expect(p('yesterday')).toBe('2026-12-13..2026-12-13');
    expect(p('this week')).toBe('2026-12-14..2026-12-14');
    expect(p('last week')).toBe('2026-12-07..2026-12-13');
    expect(p('last month')).toBe('2026-11-01..2026-11-30');
    expect(p('this year')).toBe('2026-01-01..2026-12-14');
    expect(p('last year')).toBe('2025-01-01..2025-12-31');
    expect(p('last 7 days')).toBe('2026-12-08..2026-12-14');
    expect(p('in november')).toBe('2026-11-01..2026-11-30');
    expect(p('in dec')).toBe('2026-12-01..2026-12-14');
    expect(p('nothing named')).toBe('2026-12-01..2026-12-14');
    expect(periodOf(' in march ', '2026-02-10').from).toBe('2025-03-01');
    expect(periodOf(' ever ', TODAY).label).toBe('all time');
    expect(periodOf(' last month ', '2026-01-15').from).toBe('2025-12-01');
  });
});

describe('ask', () => {
  it('totals a category in a period', () => {
    expect(run('How much on fuel last month?')).toMatchObject({ title: 'Spent on Fuel · last month', value: 'AED 300.00', detail: '1 payment, ENOC 1042.' });
    const g = run('how much did I spend on groceries this year')!;
    expect(g.value).toBe('AED 306.50');
    expect(g.entries.map((x) => x.id)).toEqual(['1', '6']);
  });
  it('totals everything, leaving transfers and income out', () => {
    expect(run('total spent this month')).toMatchObject({ title: 'Spent · this month', value: 'AED 493.50' });
  });
  it('knows a shop by its first word', () => {
    expect(run('how many times at starbucks this month')).toMatchObject({ title: 'Times at STARBUCKS MOE · this month', value: '2', detail: 'AED 97.00 in all, AED 48.50 each time on average.' });
    expect(run('how much at carrefour ever')!.value).toBe('AED 405.50');
  });
  it('finds the biggest and the average', () => {
    expect(run('biggest spend last week')).toMatchObject({ value: 'AED 310.00', detail: 'ENOC 1042 on 12/12. 4 payments in all.' });
    expect(run('average per day this month')).toMatchObject({ title: 'Average a day · this month', value: 'AED 35.25', detail: 'AED 493.50 over 14 days, 4 payments.' });
  });
  it('answers income questions', () => {
    expect(run('how much did I earn this month')).toMatchObject({ title: 'Received · this month', value: 'AED 15,000.00' });
    expect(run('biggest income this year')!.title).toBe('Biggest income · this year');
  });
  it('says Nothing when no entry matches, and stays out of plain searches', () => {
    expect(run('how much on transport today')).toMatchObject({ value: 'Nothing', entries: [] });
    expect(run('carrefour')).toBeNull();
    expect(run('142.30')).toBeNull();
    expect(run('')).toBeNull();
  });
  it('offers examples from the person’s own data', () => {
    expect(askExamples(ENTRIES, DEFAULT_CATEGORIES)).toEqual(['How much on fuel last month', 'Biggest spend this week', 'How many times at CARREFOUR', 'Average per day this month']);
    expect(askExamples([], DEFAULT_CATEGORIES)).toHaveLength(3);
  });
});
