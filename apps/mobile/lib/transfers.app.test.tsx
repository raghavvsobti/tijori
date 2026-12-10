// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Account, type Entry } from '@tijori/core';
import { sqliteStorage } from '@tijori/db';
import { openNodeDb } from '@tijori/db/node';
import { AppStateProvider, useAppState } from './app-state';

type Api = ReturnType<typeof useAppState>;
function Probe({ onReady }: { onReady: (v: Api) => void }) {
  onReady(useAppState());
  return null;
}

const enbd: Account = { id: 'enbd', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Emirates NBD', smsSenders: ['ENBD'] };
const liv: Account = { id: 'liv', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'Liv', smsSenders: ['Liv'] };
const e = (id: string, accountId: string, minor: number, at: string, over: Partial<Entry> = {}): Entry => ({
  id,
  accountId,
  kind: minor < 0 ? 'expense' : 'income',
  money: { minor, currency: 'AED' },
  occurredAt: at,
  source: 'sms',
  ...over,
});

function open(entries: Entry[], extraCats = DEFAULT_CATEGORIES.filter((c) => c.id !== 'own-transfer' && c.id !== 'deposit')) {
  const storage = sqliteStorage(openNodeDb());
  storage.replace({ accounts: [enbd, liv], categories: [...extraCats], rules: [], entries });
  let api!: Api;
  render(
    <AppStateProvider storage={storage}>
      <Probe onReady={(v) => (api = v)} />
    </AppStateProvider>,
  );
  return { storage, get: () => api, act: (fn: (a: Api) => void) => act(() => fn(api)) };
}

describe('own account transfers in the app', () => {
  it('turns the user’s own "Internal Transfer" category into a transfer category, with its icon, on first open', () => {
    const cats = [...DEFAULT_CATEGORIES.filter((c) => c.id !== 'own-transfer' && c.id !== 'deposit'), { id: 'cat_it', name: 'Internal Transfer', kind: 'expense' as const }];
    const h = open([e('a', 'enbd', -200000, '2026-12-10T22:26', { categoryId: 'cat_it' })], cats);
    expect(h.storage.store.categories().find((c) => c.id === 'cat_it')?.kind).toBe('transfer');
    expect(h.storage.store.categories().some((c) => c.id === 'deposit')).toBe(true);
    expect(h.storage.store.entries().find((x) => x.id === 'a')?.kind).toBe('transfer');
    expect(JSON.parse(h.storage.settings.get('categoryLooks') ?? '{}').cat_it).toEqual({ icon: 'transfer', tone: 'blue' });
  });

  it('picking the transfer category on one leg links its twin on the other account', () => {
    const h = open([e('a', 'enbd', -200000, '2026-12-10T22:26', { categoryId: 'shopping' }), e('b', 'liv', 200000, '2026-12-10T22:27', { categoryId: 'other-income' })]);
    const a = h.storage.store.entries().find((x) => x.id === 'a')!;
    h.act((api) => api.updateEntry({ ...a, kind: 'transfer', categoryId: 'own-transfer' }));
    const [x, y] = ['a', 'b'].map((id) => h.storage.store.entries().find((z) => z.id === id)!);
    expect(x).toMatchObject({ kind: 'transfer' });
    expect(y).toMatchObject({ kind: 'transfer', categoryId: 'own-transfer' });
    expect(x!.transferId).toBeTruthy();
    expect(x!.transferId).toBe(y!.transferId);
  });

  it('fixes old pairs in one go', () => {
    const h = open([e('a', 'enbd', -5000, '2026-12-10T10:00'), e('b', 'liv', 5000, '2026-12-10T10:01')]);
    let n = 0;
    h.act((api) => {
      n = api.fixTransfers([[h.storage.store.entries()[0]!, h.storage.store.entries()[1]!]], []);
    });
    expect(n).toBe(2);
    expect(h.storage.store.entries().every((x) => x.kind === 'transfer' && x.transferId)).toBe(true);
  });
});
