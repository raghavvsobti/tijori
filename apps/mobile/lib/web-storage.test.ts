import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Entry } from '@tijori/core';
import { browserStorage, clearBrowser, type KeyValue } from './web-storage';

class Fake implements KeyValue {
  m = new Map<string, string>();
  full = false;
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (this.full) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  };
  removeItem = (k: string) => void this.m.delete(k);
  get length() {
    return this.m.size;
  }
  key = (i: number) => [...this.m.keys()][i] ?? null;
}

const entry = (id: string): Entry => ({ id, accountId: 'a', kind: 'expense', money: { minor: -100, currency: 'INR' }, occurredAt: '2026-12-01T10:00', source: 'manual' });
const now = (fn: () => void) => fn();

describe('browser storage', () => {
  it('keeps the ledger and settings across a reload', () => {
    const kv = new Fake();
    const a = browserStorage(kv, now);
    a.replace({ accounts: [{ id: 'a', profileId: 'me', currency: 'INR', kind: 'cash', institution: 'Cash wallet', smsSenders: [] }], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [] });
    a.store.saveEntry(entry('e1'));
    a.store.saveEntry(entry('e2'));
    a.store.deleteEntry('e1');
    a.settings.set('budgets', '[1]');
    a.settings.set('onboarded', '1');
    const b = browserStorage(kv, now);
    expect(b.store.entries().map((e) => e.id)).toEqual(['e2']);
    expect(b.store.accounts().map((x) => x.id)).toEqual(['a']);
    expect(b.store.categories()).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(b.settings.get('budgets')).toBe('[1]');
    b.settings.set('budgets', '');
    expect(browserStorage(kv, now).settings.get('budgets')).toBeNull();
  });
  it('writes once for a burst of changes', () => {
    const kv = new Fake();
    const later: (() => void)[] = [];
    const s = browserStorage(kv, (fn) => void later.push(fn));
    for (let i = 0; i < 50; i++) s.store.saveEntry(entry(`e${i}`));
    expect(later).toHaveLength(1);
    expect(kv.getItem('tijori:ledger')).toBeNull();
    later[0]!();
    expect(browserStorage(kv, now).store.entries()).toHaveLength(50);
  });
  it('keeps working when the browser storage is full, and saves once there is room', () => {
    const kv = new Fake();
    const s = browserStorage(kv, now);
    kv.full = true;
    s.store.saveEntry(entry('e1'));
    expect(s.store.entries()).toHaveLength(1);
    s.settings.set('x', '1');
    kv.full = false;
    s.flush();
    expect(browserStorage(kv, now).store.entries()).toHaveLength(1);
  });
  it('starts empty from damaged or old data, and erase clears only its own keys', () => {
    const kv = new Fake();
    kv.setItem('tijori:ledger', '{not json');
    kv.setItem('other-site', 'keep');
    expect(browserStorage(kv, now).store.entries()).toEqual([]);
    kv.setItem('tijori:ledger', JSON.stringify({ v: 9 }));
    expect(browserStorage(kv, now).store.entries()).toEqual([]);
    clearBrowser(kv);
    expect([...kv.m.keys()]).toEqual(['other-site']);
  });
  it('reads still work after the ledger is replaced', () => {
    const kv = new Fake();
    const s = browserStorage(kv, now);
    s.store.saveEntry(entry('old'));
    s.replace({ accounts: [], categories: [], rules: [], entries: [entry('new')] });
    expect(s.store.entries().map((e) => e.id)).toEqual(['new']);
    expect(s.store.candidates()).toEqual([]);
    expect(
      browserStorage(kv, now)
        .store.entries()
        .map((e) => e.id),
    ).toEqual(['new']);
  });
});
