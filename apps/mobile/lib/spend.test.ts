import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { spendByCurrency } from './spend';

const expense = (id: string, minor: number, currency: 'AED' | 'USD' | 'INR', categoryId: string) =>
  anEntry({ id, kind: 'expense', money: { minor: -minor, currency }, categoryId });

describe('spendByCurrency', () => {
  it('keeps AED, USD and INR in separate groups', () => {
    const groups = spendByCurrency([expense('a', 9_500, 'AED', 'fuel'), expense('b', 1_200, 'USD', 'dining'), expense('c', 45_000, 'INR', 'dining')]);
    expect(groups.map((g) => g.currency).sort()).toEqual(['AED', 'INR', 'USD']);
    expect(groups.find((g) => g.currency === 'USD')?.rows).toEqual([{ categoryId: 'dining', minor: 1_200 }]);
  });

  it('adds up one category within a currency and sorts the biggest first', () => {
    const [aed] = spendByCurrency([expense('a', 1_000, 'AED', 'fuel'), expense('b', 5_000, 'AED', 'groceries'), expense('c', 2_000, 'AED', 'fuel')]);
    expect(aed?.rows).toEqual([
      { categoryId: 'groceries', minor: 5_000 },
      { categoryId: 'fuel', minor: 3_000 },
    ]);
  });

  it('skips uncategorized entries and income', () => {
    const groups = spendByCurrency([anEntry({ id: 'u', kind: 'expense', money: { minor: -100, currency: 'AED' } }), anEntry({ id: 'i', kind: 'income', money: { minor: 5_000, currency: 'AED' }, categoryId: 'salary' })]);
    expect(groups).toEqual([]);
  });
});
