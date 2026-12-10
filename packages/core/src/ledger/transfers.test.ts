import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './categories';
import { asTransfer, entryKindFor, findTransferFixes, looksLikeTransfer, transferPartner } from './transfers';
import type { Entry } from './types';

const e = (id: string, accountId: string, minor: number, occurredAt: string, over: Partial<Entry> = {}): Entry => ({
  id,
  accountId,
  kind: minor < 0 ? 'expense' : 'income',
  money: { minor, currency: 'AED' },
  occurredAt,
  source: 'sms',
  ...over,
});

describe('transfers', () => {
  it('a category decides whether an entry counts', () => {
    const cat = (id: string) => DEFAULT_CATEGORIES.find((c) => c.id === id);
    expect(entryKindFor(cat('own-transfer'), -100)).toBe('transfer');
    expect(entryKindFor(cat('deposit'), -100)).toBe('investment');
    expect(entryKindFor(cat('fuel'), -100)).toBe('expense');
    expect(entryKindFor(cat('salary'), 100)).toBe('income');
  });

  it('knows a transfer category by its name', () => {
    expect(looksLikeTransfer('Internal Transfer')).toBe(true);
    expect(looksLikeTransfer('Self transfers')).toBe(true);
    expect(looksLikeTransfer('Transport')).toBe(false);
  });

  it('finds the twin leg: other account, opposite amount, closest in time', () => {
    const out = e('a', 'enbd', -200000, '2026-12-10T22:26');
    const list = [out, e('b', 'liv', 200000, '2026-12-11T09:00'), e('c', 'liv', 200000, '2026-12-10T22:27'), e('d', 'enbd', 200000, '2026-12-10T22:26'), e('x', 'liv', 199999, '2026-12-10T22:26')];
    expect(transferPartner(out, list)?.id).toBe('c');
    const [l1, l2] = asTransfer(out, transferPartner(out, list), 'trf1', 'own-transfer');
    expect(l1).toMatchObject({ kind: 'transfer', transferId: 'trf1', categoryId: 'own-transfer' });
    expect(l2).toMatchObject({ id: 'c', kind: 'transfer', transferId: 'trf1' });
  });

  it('finds old pairs that count twice, and transfer-category entries that still count', () => {
    const cats = [...DEFAULT_CATEGORIES, { id: 'cat_it', name: 'Internal Transfer', kind: 'transfer' as const }];
    const entries = [
      e('a', 'enbd', -200000, '2026-12-10T22:26', { categoryId: 'cat_it' }),
      e('b', 'liv', 200000, '2026-12-10T22:27'),
      // two days apart and neither says transfer: not paired
      e('c', 'enbd', -5000, '2026-12-01T10:00'),
      e('d', 'liv', 5000, '2026-12-03T10:00'),
      // filed under transfer with no twin
      e('s', 'enbd', -9000, '2026-12-05T10:00', { categoryId: 'cat_it' }),
      // already linked
      e('t1', 'enbd', -100, '2026-12-05T10:00', { kind: 'transfer', transferId: 'x' }),
      e('t2', 'liv', 100, '2026-12-05T10:00', { kind: 'transfer', transferId: 'x' }),
    ];
    const f = findTransferFixes(entries, cats);
    expect(f.pairs.map(([o, i]) => [o.id, i.id])).toEqual([['a', 'b']]);
    expect(f.singles.map((x) => x.id)).toEqual(['s']);
  });
});

describe('balancesAfter', () => {
  it('gives each entry its account balance right after it, like a statement', async () => {
    const { balancesAfter } = await import('./ledger');
    const list = [e('o', 'liv', 625114, '2026-12-01T00:00', { kind: 'opening' }), e('b', 'liv', -600000, '2026-12-10T22:59'), e('x', 'enbd', -500, '2026-12-10T22:00'), e('a', 'liv', 1000, '2026-12-05T10:00')];
    const m = balancesAfter(list);
    expect(m.get('a')?.minor).toBe(626114);
    expect(m.get('b')?.minor).toBe(26114);
    expect(m.get('x')?.minor).toBe(-500);
  });
});
