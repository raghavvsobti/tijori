import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Account, type Entry } from '@tijori/core';
import { memoryStorage } from '@tijori/capture';
import { inScope, isPersonAccount, personLabel, personTag, scopedStore, setPersonLabels } from './people';

const acct = (id: string, profileId = 'me'): Account => ({ id, profileId, currency: 'INR', kind: 'bank', institution: 'HDFC', smsSenders: ['HDFCBK'] });
const entry = (id: string, accountId: string): Entry => ({ id, accountId, kind: 'expense', money: { minor: -100, currency: 'INR' }, occurredAt: '2026-12-01T10:00', source: 'manual' });
const MOM = personTag('v1');

describe('people', () => {
  const { store } = memoryStorage({ accounts: [acct('mine'), acct('hers', MOM)], categories: [...DEFAULT_CATEGORIES], rules: [], entries: [entry('e1', 'mine'), entry('e2', 'hers')] });
  it('tells watched accounts apart', () => {
    expect(isPersonAccount(acct('x', MOM))).toBe(true);
    expect(isPersonAccount(acct('x'))).toBe(false);
    expect(inScope(acct('x', MOM), 'me')).toBe(false);
    expect(inScope(acct('x', MOM), MOM)).toBe(true);
    expect(inScope(acct('x'), MOM)).toBe(false);
    expect(inScope(acct('x'), 'all')).toBe(true);
  });
  it('shows each scope only its own accounts and entries', () => {
    const ids = (s: ReturnType<typeof scopedStore>) => [s.accounts().map((a) => a.id), s.entries().map((e) => e.id)];
    expect(ids(scopedStore(store, 'me'))).toEqual([['mine'], ['e1']]);
    expect(ids(scopedStore(store, MOM))).toEqual([['hers'], ['e2']]);
    expect(ids(scopedStore(store, 'all'))).toEqual([
      ['mine', 'hers'],
      ['e1', 'e2'],
    ]);
  });
  it('writes through a narrowed view to the real store', () => {
    const v = scopedStore(store, 'me');
    v.saveEntry(entry('e3', 'hers'));
    expect(store.entries().map((e) => e.id)).toContain('e3');
    expect(v.entries().map((e) => e.id)).not.toContain('e3');
    v.deleteEntry('e3');
    expect(store.entries().map((e) => e.id)).not.toContain('e3');
  });
  it('keeps names for watched people', () => {
    setPersonLabels({ [MOM]: 'Mummy' });
    expect(personLabel(MOM)).toBe('Mummy');
    expect(personLabel('me')).toBeUndefined();
    setPersonLabels({});
  });
});
