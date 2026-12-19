import type { Category } from './types';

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
  { id: 'own-transfer', name: 'Internal transfer', kind: 'transfer' },
  { id: 'deposit', name: 'Deposit (FD/RD)', kind: 'investment' },
  { id: 'give-take', name: 'Give & take', kind: 'transfer' },
];
