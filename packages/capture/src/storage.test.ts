import { describe, expect, it } from 'vitest';
import { anAccount } from '@tijori/test-kit';
import { memoryStorage } from './storage';

describe('memoryStorage', () => {
  it('starts empty with no settings', () => {
    const s = memoryStorage();
    expect(s.store.accounts()).toEqual([]);
    expect(s.settings.get('signedIn')).toBeNull();
  });

  it('stores settings and replaces the ledger without touching them', () => {
    const s = memoryStorage();
    s.settings.set('signedIn', '1');
    const next = s.replace({ accounts: [anAccount({ id: 'a' })], categories: [], rules: [], entries: [] });
    expect(s.store).toBe(next);
    expect(s.store.accounts()).toHaveLength(1);
    expect(s.settings.get('signedIn')).toBe('1');
  });
});
