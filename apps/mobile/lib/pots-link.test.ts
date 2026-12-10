import { describe, expect, it } from 'vitest';
import type { Account } from '@tijori/core';
import { potLinks } from './pots';

const acc = (id: string, kind: Account['kind'], institution: string, currency: Account['currency'] = 'AED'): Account => ({ id, profileId: 'me', kind, institution, currency, smsSenders: [] });

describe('potLinks', () => {
  it('links an unlinked pot to the one bank whose name starts the same', () => {
    expect(potLinks([acc('liv', 'bank', 'Liv'), acc('enbd', 'bank', 'Emirates NBD'), acc('g', 'pot', 'Liv Goal')], {})).toEqual([{ potId: 'g', parentId: 'liv' }]);
  });
  it('keeps a link the user chose, and skips a pot with no clear bank', () => {
    expect(potLinks([acc('liv', 'bank', 'Liv'), acc('g', 'pot', 'Liv Goal')], { g: { ratePct: 4, basis: 360, parentId: 'x' } })).toEqual([{ potId: 'g', parentId: 'x' }]);
    expect(potLinks([acc('enbd', 'bank', 'Emirates NBD'), acc('g', 'pot', 'Rainy day')], {})).toEqual([]);
  });
});
