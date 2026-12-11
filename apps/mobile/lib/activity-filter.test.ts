import { describe, expect, it } from 'vitest';
import type { Account } from '@tijori/core';
import { passes, sourceChips } from './activity-filter';

const acc = (id: string, kind: Account['kind'], institution: string, last4?: string): Account => ({ id, profileId: 'me', currency: 'AED', kind, institution, smsSenders: [], ...(last4 ? { last4 } : {}) });
const list = [acc('c1', 'card', 'ADCB', '9999'), acc('b2', 'bank', 'Liv'), acc('b1', 'bank', 'Emirates NBD', '1234'), acc('w', 'cash', 'Cash')];

describe('activity source filter', () => {
  it('lists All, kinds with two or more accounts, then each account banks first', () => {
    expect(sourceChips(list).map((c) => c.label)).toEqual(['All', 'All banks', 'Emirates NBD ••1234', 'Liv', 'ADCB ••9999', 'Cash wallet']);
    expect(sourceChips([]).map((c) => c.key)).toEqual(['all']);
  });

  it('keeps entries of the chosen account or kind', () => {
    expect(passes('all', 'zz', list)).toBe(true);
    expect(passes('acc:b2', 'b2', list)).toBe(true);
    expect(passes('acc:b2', 'b1', list)).toBe(false);
    expect(passes('kind:bank', 'b1', list)).toBe(true);
    expect(passes('kind:bank', 'c1', list)).toBe(false);
    expect(passes('kind:card', 'gone', list)).toBe(false);
  });
});
