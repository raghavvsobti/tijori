import { describe, expect, it } from 'vitest';
import type { Account, Category, Entry } from '@tijori/core';
import { ask } from './engine';
import { TOOLS, byName, mainCurrency, runTool, systemPrompt, type Book } from './tools';
import type { FetchLike, FetchResponse } from './types';

const accounts: Account[] = [
  { id: 'a_bank', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Liv', last4: '4821', smsSenders: [] },
  { id: 'a_cash', profileId: 'me', currency: 'AED', kind: 'cash', institution: 'Cash', smsSenders: [] },
  { id: 'a_inr', profileId: 'me', currency: 'INR', kind: 'bank', institution: 'Axis', last4: '1129', smsSenders: [] },
];
const categories: Category[] = [
  { id: 'c_fuel', name: 'Fuel', kind: 'expense' },
  { id: 'c_food', name: 'Food & dining', kind: 'expense' },
  { id: 'c_rent', name: 'Rent', kind: 'expense' },
  { id: 'c_salary', name: 'Salary', kind: 'income' },
  { id: 'give-take', name: 'Give & take', kind: 'expense' },
];
let n = 0;
const e = (accountId: string, kind: Entry['kind'], amount: number, day: string, merchant?: string, categoryId?: string): Entry => ({
  id: `e${n++}`,
  accountId,
  kind,
  money: { minor: Math.round(amount * 100), currency: accounts.find((a) => a.id === accountId)!.currency },
  occurredAt: `${day}T10:00`,
  source: 'manual',
  ...(merchant ? { merchant } : {}),
  ...(categoryId ? { categoryId } : {}),
});
const entries: Entry[] = [
  e('a_bank', 'opening', 5000, '2026-10-01'),
  e('a_bank', 'income', 12000, '2026-12-01', 'Acme', 'c_salary'),
  e('a_bank', 'expense', -120, '2026-12-03', 'ENOC', 'c_fuel'),
  e('a_bank', 'expense', -80.5, '2026-12-10', 'ENOC', 'c_fuel'),
  e('a_cash', 'expense', -45, '2026-12-12', 'Karak House', 'c_food'),
  e('a_bank', 'expense', -4000, '2026-12-02', 'Landlord', 'c_rent'),
  e('a_bank', 'expense', -150, '2026-11-20', 'ENOC', 'c_fuel'),
  e('a_bank', 'transfer', -500, '2026-12-05'),
  e('a_inr', 'expense', -900, '2026-12-06', 'Swiggy', 'c_food'),
];
const book: Book = { now: '2026-12-22T23:40', accounts, categories, entries, budgets: [{ categoryId: 'c_fuel', currency: 'AED', limitMinor: 40000 }], people: [], goals: [], holdings: [], deposits: [], netWorth: {}, upcoming: [] };
const run = (name: string, args: Record<string, unknown> = {}) => runTool(book, { id: 't', name, args });
const json = (name: string, args: Record<string, unknown> = {}) => JSON.parse(run(name, args).result) as Record<string, any>;

describe('reading tools', () => {
  it('gives balances and this month against last month', () => {
    const o = json('get_overview');
    expect(o.accounts[0]).toMatchObject({ name: 'Liv ••4821', balance: 12149.5 });
    expect(o.this_month.AED).toEqual({ spent: 4245.5, earned: 12000 });
    expect(o.this_month.INR).toEqual({ spent: 900, earned: 0 });
    expect(o.last_month.AED).toEqual({ spent: 150, earned: 0 });
  });

  it('finds the payments at one shop and totals them', () => {
    const r = json('find_entries', { merchant: 'enoc', from: '2026-12-01' });
    expect(r.found).toBe(2);
    expect(r.signed_totals).toEqual({ AED: -200.5 });
    expect(r.rows[0]).toMatchObject({ date: '2026-12-10', amount: -80.5, category: 'Fuel', account: 'Liv ••4821' });
  });

  it('leaves opening balances out and can sort by size', () => {
    const r = json('find_entries', { sort: 'largest', limit: 2 });
    expect(r.rows.map((x: { amount: number }) => x.amount)).toEqual([12000, -4000]);
    expect(r.found).toBe(8);
  });

  it('names the real categories when it is asked for one that does not exist', () => {
    expect(json('find_entries', { category: 'Petrol station' }).error).toMatch(/Categories: Fuel, Food & dining/);
  });

  it('groups spending by category, without transfers, one total for each currency', () => {
    const r = json('spending_summary', { from: '2026-12-01', to: '2026-12-31', group_by: 'category' });
    const aed = r.by_currency.find((c: { currency: string }) => c.currency === 'AED');
    expect(aed.total).toBe(4245.5);
    expect(aed.groups).toEqual([
      { label: 'Rent', total: 4000, count: 1 },
      { label: 'Fuel', total: 200.5, count: 2 },
      { label: 'Food & dining', total: 45, count: 1 },
    ]);
    expect(r.by_currency.find((c: { currency: string }) => c.currency === 'INR').total).toBe(900);
  });

  it('groups by month in date order', () => {
    const r = json('spending_summary', { from: '2026-11-01', to: '2026-12-31', group_by: 'month', category: 'fuel' });
    expect(r.by_currency[0].groups).toEqual([
      { label: '2026-11', total: 150, count: 1 },
      { label: '2026-12', total: 200.5, count: 2 },
    ]);
  });

  it('shows what is left in each budget', () => {
    const r = json('get_budgets');
    expect(r.days_left).toBe(9);
    expect(r.budgets).toEqual([{ category: 'Fuel', currency: 'AED', limit: 400, spent: 200.5, left: 199.5 }]);
  });
});

describe('propose_entry', () => {
  it('makes a card that waits for Save, on the account this shop was last paid from', () => {
    const out = run('propose_entry', { kind: 'expense', amount: 45, category: 'food', merchant: 'Karak House' });
    expect(out.cards).toHaveLength(1);
    const card = out.cards![0]!;
    expect(card).toMatchObject({ type: 'entry', status: 'pending', draft: { kind: 'expense', minor: 4500, currency: 'AED', accountId: 'a_cash', categoryId: 'c_food', merchant: 'Karak House', date: '2026-12-22' } });
    expect(out.result).toMatch(/NOT saved yet/);
  });

  it('uses the category a known shop always gets when none is given', () => {
    const out = run('propose_entry', { kind: 'expense', amount: 60, merchant: 'enoc' });
    expect(out.cards![0]).toMatchObject({ draft: { categoryId: 'c_fuel', accountId: 'a_bank' } });
  });

  it('asks for a real category instead of guessing', () => {
    const out = run('propose_entry', { kind: 'expense', amount: 60, category: 'Spaceships' });
    expect(out.cards).toBeUndefined();
    expect(out.result).toMatch(/pick a category from this list.*Fuel, Food & dining, Rent/);
    expect(out.result).not.toMatch(/Give & take/);
  });

  it('refuses a future date, a missing amount and Give & take', () => {
    expect(run('propose_entry', { kind: 'expense', amount: 10, category: 'Fuel', date: '2026-12-25' }).result).toMatch(/not after today/);
    expect(run('propose_entry', { kind: 'expense', category: 'Fuel' }).result).toMatch(/Ask the user for the amount/);
    expect(run('propose_entry', { kind: 'expense', amount: 10, category: 'give & take' }).result).toMatch(/need a person/);
  });

  it('files income under an income category and takes the named account', () => {
    const out = run('propose_entry', { kind: 'income', amount: '1,500', category: 'Salary', account: 'axis', date: '2026-12-20' });
    expect(out.cards![0]).toMatchObject({ draft: { kind: 'income', minor: 150000, currency: 'INR', accountId: 'a_inr', categoryId: 'c_salary', date: '2026-12-20' } });
  });
});

describe('other tools', () => {
  it('prepares a budget in the main currency', () => {
    expect(mainCurrency(accounts)).toBe('AED');
    expect(run('propose_budget', { category: 'Food', limit: 800 }).cards![0]).toMatchObject({ type: 'budget', categoryId: 'c_food', currency: 'AED', limitMinor: 80000, status: 'pending' });
  });

  it('draws a chart only with real numbers', () => {
    expect(
      run('show_chart', {
        title: 'By category',
        points: [
          { label: 'Rent', value: 4000 },
          { label: 'Fuel', value: 'x' },
        ],
      }).result,
    ).toMatch(/at least 2 points/);
    const ok = run('show_chart', {
      title: 'By category',
      unit: 'AED',
      points: [
        { label: 'Rent', value: 4000 },
        { label: 'Fuel', value: 200.5 },
      ],
    });
    expect(ok.cards![0]).toMatchObject({
      type: 'chart',
      title: 'By category',
      unit: 'AED',
      points: [
        { label: 'Rent', value: 4000 },
        { label: 'Fuel', value: 200.5 },
      ],
    });
  });

  it('answers an unknown tool with words, never a crash', () => {
    expect(run('delete_everything').result).toMatch(/no tool called delete_everything/);
  });

  it('matches loosely typed names', () => {
    expect(byName(categories, 'food', (c) => c.name)?.id).toBe('c_food');
    expect(byName(categories, 'Food and dining out', (c) => c.name)).toBeUndefined();
    expect(byName(categories, '', (c) => c.name)).toBeUndefined();
  });

  it('tells the model the date, accounts and categories, but no amounts', () => {
    const p = systemPrompt(book, { userName: 'Raghav' });
    expect(p).toContain('2026-12-22 23:40 (Tuesday)');
    expect(p).toContain('Liv ••4821 (bank, AED)');
    expect(p).toContain('Spending categories: Fuel, Food & dining, Rent.');
    expect(p).toContain('Raghav');
    expect(p).not.toMatch(/12149|4245/);
    expect(systemPrompt(book, { voice: true })).toMatch(/listening, not reading/);
  });

  it('gives every tool a name and a schema each provider accepts', () => {
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.parameters.type).toBe('object');
      for (const r of t.parameters.required ?? []) expect(Object.keys(t.parameters.properties)).toContain(r);
    }
  });
});

describe('ask', () => {
  const sse = (events: unknown[]): string => events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join('');
  const res = (body: string): FetchResponse => ({ ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body), arrayBuffer: async () => new ArrayBuffer(0), body: null });

  it('runs the tool the model asks for and hands back the card and the final words', async () => {
    const answers = [
      sse([
        { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu1', name: 'propose_entry', input: {} } },
        { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"kind":"expense","amount":45,"category":"Food","merchant":"Car wash"}' } },
        { type: 'message_delta', usage: { output_tokens: 20 } },
      ]),
      sse([
        { type: 'message_start', message: { usage: { input_tokens: 300 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Ready. Check it and tap Save.' } },
        { type: 'message_delta', usage: { output_tokens: 9 } },
      ]),
    ];
    const bodies: string[] = [];
    const fetch: FetchLike = async (_url, init) => {
      bodies.push(init?.body ?? '');
      return res(answers.shift()!);
    };
    const status: (string | null)[] = [];
    const out = await ask({ provider: 'claude', key: 'k', model: 'm', book: () => book, history: [{ role: 'user', text: 'add 45 for car wash' }], fetch, onText: () => undefined, onStatus: (s) => status.push(s), onCards: () => undefined });
    expect(out.text).toBe('Ready. Check it and tap Save.');
    expect(out.cards).toHaveLength(1);
    expect(out.cards[0]).toMatchObject({ type: 'entry', draft: { minor: 4500, merchant: 'Car wash', categoryId: 'c_food' } });
    expect(out.usage).toEqual({ input: 300, output: 29 });
    expect(status).toContain('Preparing the entry');
    expect(bodies[1]).toContain('NOT saved yet');
  });
});
