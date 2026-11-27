import { describe, expect, it } from 'vitest';
import { anAccount, anEntry } from '@tijori/test-kit';
import { MemoryStore } from './memory-store';

describe('MemoryStore', () => {
  it('lists the categories it was constructed with', () => {
    const store = new MemoryStore([], [], [], [{ id: 'fuel', name: 'Fuel', kind: 'expense' }]);
    expect(store.categories()).toEqual([{ id: 'fuel', name: 'Fuel', kind: 'expense' }]);
  });

  it('removes a candidate by id, leaving the others', () => {
    const store = new MemoryStore([anAccount({ id: 'enbd' })]);
    store.saveCandidate({ id: 'c1', rawMessageId: 'm1', accountId: 'enbd', money: { minor: -100, currency: 'AED' }, occurredAt: '2026-11-27T10:00', suggestedCategoryId: undefined });
    store.saveCandidate({ id: 'c2', rawMessageId: 'm2', accountId: 'enbd', money: { minor: -200, currency: 'AED' }, occurredAt: '2026-11-27T11:00', suggestedCategoryId: undefined });
    store.removeCandidate('c1');
    expect(store.candidates().map((c) => c.id)).toEqual(['c2']);
  });

  it('deletes an entry by id, leaving the others', () => {
    const a = anEntry({ id: 'e1' });
    const b = anEntry({ id: 'e2' });
    const store = new MemoryStore([], [], [a, b]);
    store.deleteEntry('e1');
    expect(store.entries().map((e) => e.id)).toEqual(['e2']);
  });

  it('deleting an id that is not there changes nothing', () => {
    const a = anEntry({ id: 'e1' });
    const store = new MemoryStore([], [], [a]);
    store.deleteEntry('does-not-exist');
    expect(store.entries()).toEqual([a]);
  });

  it('adds a rule at runtime, on top of any it was constructed with', () => {
    const store = new MemoryStore([], [{ id: 'r0', categoryId: 'fuel', keywords: ['ENOC'] }]);
    store.addRule({ id: 'r1', categoryId: 'groceries', keywords: ['CARREFOUR'] });
    expect(store.rules().map((r) => r.id)).toEqual(['r0', 'r1']);
  });
});
