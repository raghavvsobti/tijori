import { describe, expect, it } from 'vitest';
import { openNodeDb } from './node';
import { getSetting, setSetting } from './settings';
import { clearStore, seedStore } from './store';

describe('app settings', () => {
  it('returns null for a key that was never set', () => {
    expect(getSetting(openNodeDb(), 'signedIn')).toBeNull();
  });

  it('stores a value and overwrites it on a second set', () => {
    const db = openNodeDb();
    setSetting(db, 'signedIn', '1');
    expect(getSetting(db, 'signedIn')).toBe('1');
    setSetting(db, 'signedIn', '0');
    expect(getSetting(db, 'signedIn')).toBe('0');
  });

  it('survives clearing and reseeding the ledger', () => {
    const db = openNodeDb();
    setSetting(db, 'lastScanAt', '1700000000000');
    clearStore(db);
    seedStore(db, { accounts: [], categories: [], rules: [], entries: [] });
    expect(getSetting(db, 'lastScanAt')).toBe('1700000000000');
  });
});
