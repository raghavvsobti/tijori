import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { greetingName, initialOf, inrFirst, recentEntries } from './simple-mode';

const e = (id: string, kind: Entry['kind'], at: string): Entry => ({ id, accountId: 'a', kind, money: { minor: -1, currency: 'INR' }, occurredAt: at, source: 'manual' }) as Entry;

describe('simple mode', () => {
  it('greets by first name, or "there"', () => {
    expect(greetingName(null)).toBe('there');
    expect(greetingName('')).toBe('there');
    expect(greetingName('Mom')).toBe('Mom');
    expect(greetingName('"Sunita Rao"')).toBe('Sunita');
    expect(greetingName('  ')).toBe('there');
    expect(initialOf('Mom')).toBe('M');
    expect(initialOf('there')).toBe('T');
  });

  it('puts INR first', () => {
    expect(inrFirst(['USD', 'AED', 'INR'])).toEqual(['INR', 'AED', 'USD']);
  });

  it('lists the newest real entries', () => {
    const list = [e('o', 'opening', '2026-12-09T00:00'), e('1', 'expense', '2026-12-01T10:00'), e('2', 'income', '2026-12-03T10:00'), e('3', 'adjustment', '2026-12-04T10:00')];
    expect(recentEntries(list).map((x) => x.id)).toEqual(['2', '1']);
    expect(recentEntries(list, 1).map((x) => x.id)).toEqual(['2']);
  });
});
