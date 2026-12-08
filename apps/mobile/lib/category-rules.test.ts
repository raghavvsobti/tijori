import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import type { Category } from '@tijori/core';
import { canDelete, cleanKeywords, isUserMade, mentions, moveEntries, pastMatches, ruleFor, setKeywords, suggestWithRules, withBudget, type CategoryKeywordRule } from './category-rules';

const rules: CategoryKeywordRule[] = [
  { categoryId: 'transport', keywords: ['Uber', 'Careem'] },
  { categoryId: 'dining', keywords: ['Uber Eats', 'Talabat'] },
  { categoryId: 'salary', keywords: ['SALARY'] },
];

describe('mentions', () => {
  it('matches whole words, case ignored', () => {
    expect(mentions('Paid AED 32 at UBER TRIP', 'uber')).toBe(true);
    expect(mentions('uber', 'Uber')).toBe(true);
    expect(mentions('Paid at Uberto Cafe', 'uber')).toBe(false);
    expect(mentions('Paid at Suber', 'uber')).toBe(false);
  });
  it('treats punctuation as a boundary', () => {
    expect(mentions('UBER*TRIP DUBAI', 'uber')).toBe(true);
    expect(mentions('pos:careem.', 'Careem')).toBe(true);
  });
  it('finds a later whole-word hit after an earlier partial one', () => {
    expect(mentions('Uberto then Uber', 'uber')).toBe(true);
  });
  it('matches phrases and ignores blank keywords', () => {
    expect(mentions('Order from Uber Eats', 'uber eats')).toBe(true);
    expect(mentions('anything', '  ')).toBe(false);
  });
});

describe('ruleFor', () => {
  it('returns the category of the matching keyword', () => {
    expect(ruleFor('Careem ride 18 AED', rules)).toBe('transport');
    expect(ruleFor('Credit: SALARY Nov', rules)).toBe('salary');
  });
  it('lets the longest keyword win', () => {
    expect(ruleFor('UBER EATS order 54.00', rules)).toBe('dining');
  });
  it('keeps the earlier rule on a tie', () => {
    expect(
      ruleFor('spinneys', [
        { categoryId: 'a', keywords: ['spinneys'] },
        { categoryId: 'b', keywords: ['Spinneys'] },
      ]),
    ).toBe('a');
  });
  it('returns null for no match, no text or no rules', () => {
    expect(ruleFor('Noon order', rules)).toBeNull();
    expect(ruleFor(undefined, rules)).toBeNull();
    expect(ruleFor('Uber', [])).toBeNull();
  });
});

describe('keyword lists', () => {
  it('cleans blanks, spaces and repeats', () => {
    expect(cleanKeywords([' Uber ', 'uber', '', 'Uber   Eats'])).toEqual(['Uber', 'Uber Eats']);
  });
  it('adds, replaces and removes one category rule', () => {
    const added = setKeywords(rules, 'fuel', ['ENOC', 'adnoc']);
    expect(added.at(-1)).toEqual({ categoryId: 'fuel', keywords: ['ENOC', 'adnoc'] });
    const replaced = setKeywords(added, 'transport', ['Careem']);
    expect(replaced[0]).toEqual({ categoryId: 'transport', keywords: ['Careem'] });
    expect(replaced).toHaveLength(4);
    expect(setKeywords(replaced, 'transport', [' '])).toHaveLength(3);
  });
});

describe('suggestWithRules', () => {
  const cats: Category[] = [
    { id: 'transport', name: 'Transport', kind: 'expense' },
    { id: 'dining', name: 'Dining', kind: 'expense' },
    { id: 'salary', name: 'Salary', kind: 'income' },
  ];
  it('uses the rule over the pipeline suggestion', () => {
    expect(suggestWithRules({ merchant: 'CAREEM', minor: -1800, suggested: 'dining' }, rules, cats)).toBe('transport');
  });
  it('reads the SMS body too', () => {
    expect(suggestWithRules({ body: 'Spent AED 54 at UBER EATS', minor: -5400, suggested: undefined }, rules, cats)).toBe('dining');
  });
  it('keeps the pipeline pick when the rule kind does not fit the direction', () => {
    expect(suggestWithRules({ merchant: 'Uber refund salary', minor: -100, suggested: 'dining' }, [{ categoryId: 'salary', keywords: ['refund salary'] }], cats)).toBe('dining');
    expect(suggestWithRules({ body: 'SALARY credited', minor: 500_000, suggested: undefined }, rules, cats)).toBe('salary');
  });
  it('keeps the pipeline pick when the rule category no longer exists', () => {
    expect(
      suggestWithRules(
        { merchant: 'Talabat', minor: -100, suggested: 'transport' },
        rules,
        cats.filter((c) => c.id !== 'dining'),
      ),
    ).toBe('transport');
  });
});

describe('past entries and deleting', () => {
  const entries = [
    anEntry({ id: 'a', kind: 'expense', merchant: 'CAREEM HALA' }),
    anEntry({ id: 'b', kind: 'expense', merchant: 'Careem', categoryId: 'dining' }),
    anEntry({ id: 'c', kind: 'income', merchant: 'Careem payout' }),
    anEntry({ id: 'd', kind: 'expense', merchant: 'Noon', note: 'careem gift card' }),
    anEntry({ id: 'e', kind: 'expense', merchant: 'Lulu' }),
  ];
  it('finds only uncategorized entries of the same kind that mention a keyword', () => {
    expect(pastMatches(entries, ['careem'], 'expense').map((e) => e.id)).toEqual(['a', 'd']);
    expect(pastMatches(entries, [], 'expense')).toEqual([]);
  });
  it('allows deleting only unused user-made categories', () => {
    expect(isUserMade('dining')).toBe(false);
    expect(isUserMade('cat_123')).toBe(true);
    expect(canDelete(entries, 'dining')).toBe(false);
    expect(canDelete(entries, 'cat_123')).toBe(true);
    expect(canDelete([anEntry({ id: 'x', categoryId: 'cat_123' })], 'cat_123')).toBe(false);
  });
  it('moves entries to another category', () => {
    expect(moveEntries(entries, 'dining', 'transport')).toEqual([{ ...entries[1], categoryId: 'transport' }]);
  });
});

describe('withBudget', () => {
  const budgets = [
    { categoryId: 'dining', currency: 'AED' as const, limitMinor: 60_000 },
    { categoryId: 'dining', currency: 'INR' as const, limitMinor: 500_000 },
  ];
  it('replaces the budget for that category and currency only', () => {
    expect(withBudget(budgets, 'dining', 'AED', 50_000)).toEqual([budgets[1], { categoryId: 'dining', currency: 'AED', limitMinor: 50_000 }]);
  });
  it('adds a new one and clears on zero or null', () => {
    expect(withBudget(budgets, 'fuel', 'AED', 30_000)).toHaveLength(3);
    expect(withBudget(budgets, 'dining', 'AED', null)).toEqual([budgets[1]]);
    expect(withBudget(budgets, 'dining', 'AED', 0)).toEqual([budgets[1]]);
  });
});
