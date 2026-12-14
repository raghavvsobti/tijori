import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { doubleCharges, twinOf } from './double-charge';

const e = (id: string, at: string, minor: number, merchant: string, accountId = 'a', kind: Entry['kind'] = 'expense'): Entry => ({ id, accountId, kind, money: { minor, currency: 'AED' }, occurredAt: at, source: 'sms', merchant });
const list = [
  e('1', '2026-12-10T10:00', -4200, 'STARBUCKS'),
  e('2', '2026-12-10T10:03', -4200, 'Starbucks '),
  e('3', '2026-12-10T18:00', -4200, 'STARBUCKS'),
  e('4', '2026-12-11T09:00', -9900, 'ENOC'),
  e('5', '2026-12-11T09:05', -9900, 'ENOC', 'other-card'),
  e('6', '2026-12-12T09:00', -5000, 'SALIK'),
  e('7', '2026-12-12T09:10', -5100, 'SALIK'),
  e('8', '2026-12-13T09:00', 7000, 'REFUND CO', 'a', 'refund'),
  e('9', '2026-12-13T09:01', 7000, 'REFUND CO', 'a', 'refund'),
  e('10', '2026-12-13T12:00', -100, ''),
  e('11', '2026-12-13T12:01', -100, ''),
];

describe('double charges', () => {
  it('pairs the same shop, amount and account minutes apart', () => {
    expect(twinOf(list[0]!, list)?.id).toBe('2');
    expect(twinOf(list[1]!, list)?.id).toBe('1');
    expect(twinOf(list[2]!, list)).toBeUndefined();
  });
  it('leaves out other accounts, other amounts, refunds and payments with no name', () => {
    for (const i of [3, 4, 5, 6, 7, 8, 9, 10]) expect(twinOf(list[i]!, list), list[i]!.id).toBeUndefined();
  });
  it('lists each pair once, and drops pairs marked fine or older than asked', () => {
    expect(doubleCharges(list, '2026-12-01').map((d) => [d.entry.id, d.twin.id])).toEqual([['2', '1']]);
    expect(doubleCharges(list, '2026-12-01', ['1'])).toEqual([]);
    expect(doubleCharges(list, '2026-12-11')).toEqual([]);
    const three = [...list, e('12', '2026-12-10T10:05', -4200, 'STARBUCKS')];
    expect(doubleCharges(three, '2026-12-01')).toHaveLength(1);
  });
});
