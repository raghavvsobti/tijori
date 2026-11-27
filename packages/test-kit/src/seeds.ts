import type { Account, Category, CategoryRule, Entry } from '@tijori/core';

export interface Seed {
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  entries: Entry[];
}

/** Every category a fresh install ships with. The categorize prompt picks from this list; the
 *  category master (backlog) is where a user adds their own later. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'fuel', name: 'Fuel', kind: 'expense' },
  { id: 'groceries', name: 'Groceries', kind: 'expense' },
  { id: 'dining', name: 'Dining', kind: 'expense' },
  { id: 'shopping', name: 'Shopping', kind: 'expense' },
  { id: 'transport', name: 'Transport', kind: 'expense' },
  { id: 'bills', name: 'Bills', kind: 'expense' },
  { id: 'entertainment', name: 'Entertainment', kind: 'expense' },
  { id: 'family-support', name: 'Family Support', kind: 'expense' },
  { id: 'salary', name: 'Salary', kind: 'income' },
  { id: 'other-income', name: 'Other income', kind: 'income' },
];

const enbd: Account = { id: 'enbd', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Emirates NBD', last4: '4821', smsSenders: ['ENBD'] };
const cash: Account = { id: 'cash', profileId: 'me', currency: 'AED', kind: 'cash', institution: 'Cash wallet', smsSenders: [] };

/** One bank account with a history-based category suggestion already in place (a prior ENOC
 *  purchase categorized as Fuel), balanced so the next ENOC SMS lands exactly on the amount the
 *  bank reports: 9,410 opening − 50 prior fuel purchase = 9,360 available before the new SMS. */
export const SEEDS: Record<string, Seed> = {
  baseline: {
    accounts: [enbd, cash],
    categories: DEFAULT_CATEGORIES,
    rules: [],
    entries: [
      { id: 'seed-opening-enbd', accountId: 'enbd', kind: 'opening', money: { minor: 941_000, currency: 'AED' }, occurredAt: '2026-11-01T00:00', source: 'manual' },
      {
        id: 'seed-prior-enoc',
        accountId: 'enbd',
        kind: 'expense',
        money: { minor: -5_000, currency: 'AED' },
        merchant: 'ENOC 1042',
        categoryId: 'fuel',
        occurredAt: '2026-11-15T09:00',
        source: 'manual',
      },
    ],
  },
  'carrefour-saved': {
    accounts: [enbd, cash],
    categories: DEFAULT_CATEGORIES,
    rules: [],
    entries: [
      { id: 'seed-opening-enbd', accountId: 'enbd', kind: 'opening', money: { minor: 941_000, currency: 'AED' }, occurredAt: '2026-11-01T00:00', source: 'manual' },
      {
        id: 'seed-carrefour',
        accountId: 'enbd',
        kind: 'expense',
        money: { minor: -14_230, currency: 'AED' },
        merchant: 'Carrefour',
        categoryId: 'groceries',
        occurredAt: '2026-11-26T18:00',
        source: 'manual',
      },
    ],
  },
};
