import { describe, expect, it } from 'vitest';
import { avatarTone, byDay, dayLabel, expenseSub, friendBalance, groupBalance, groupLook, groupStats, initials, moneyList, reminderText, transferText } from './present';
import type { SplitExpense } from './model';

const aed = (minor: number) => ({ minor, currency: 'AED' as const });

describe('names', () => {
  it('initials', () => {
    expect(initials('Ali Khan')).toBe('AK');
    expect(initials('  sara ')).toBe('S');
    expect(initials('')).toBe('?');
    expect(initials('Zoe Ann Lee')).toBe('ZA');
  });
  it('same name, same colour', () => {
    expect(avatarTone('Ali')).toBe(avatarTone('Ali'));
  });
});

describe('balances in words', () => {
  it('friend', () => {
    expect(friendBalance([]).text).toBe('settled up');
    expect(friendBalance([aed(4500)])).toEqual({ text: 'owes you AED 45.00', kind: 'owed' });
    expect(friendBalance([aed(-1200)])).toEqual({ text: 'you owe AED 12.00', kind: 'owe' });
    expect(friendBalance([aed(4500), { minor: -1000, currency: 'USD' }]).kind).toBe('mixed');
  });
  it('group', () => {
    expect(groupBalance([aed(12000)]).text).toBe('you are owed AED 120.00');
    expect(groupBalance([aed(-4000)]).text).toBe('you owe AED 40.00');
    expect(groupBalance([]).kind).toBe('settled');
  });
  it('money list', () => {
    expect(moneyList([])).toBe('Nothing');
    expect(moneyList([aed(100), { minor: 200, currency: 'USD' }])).toBe('AED 1.00 + $2.00');
  });
});

describe('reminder and transfer text', () => {
  it('asks kindly', () => {
    expect(reminderText('Ali', [aed(4500)], 'Filli Cafe')).toBe('Hey Ali, you owe me AED 45.00 for Filli Cafe. Tijori');
    expect(reminderText('Ali', [aed(4500)])).toBe('Hey Ali, you owe me AED 45.00. Tijori');
    expect(reminderText('Ali', [])).toContain('settled up');
  });
  it('who pays whom', () => {
    expect(transferText('Ali', 'You', aed(4000))).toBe('Ali pays you AED 40.00');
    expect(transferText('You', 'Sara', aed(4000))).toBe('You pay Sara AED 40.00');
  });
});

describe('days', () => {
  it('labels today and yesterday', () => {
    expect(dayLabel('2026-12-21T09:00', '2026-12-21')).toBe('Today');
    expect(dayLabel('2026-12-20T09:00', '2026-12-21')).toBe('Yesterday');
    expect(dayLabel('2026-12-14T09:00', '2026-12-21')).toBe('Mon, 14 Dec');
  });
  it('groups by day', () => {
    const g = byDay([{ at: '2026-12-21T10:00' }, { at: '2026-12-21T08:00' }, { at: '2026-12-19T08:00' }], '2026-12-21');
    expect(g.map((x) => [x.label, x.items.length])).toEqual([
      ['Today', 2],
      ['Sat, 19 Dec', 1],
    ]);
  });
});

describe('group helpers', () => {
  const e = (id: string, total: number, paid: Record<string, number>, categoryId?: string): SplitExpense => ({
    id,
    groupId: 'g',
    title: id,
    currency: 'AED',
    totalMinor: total,
    paid,
    split: { type: 'equal', members: ['a', 'b'] },
    shares: {},
    at: '2026-12-20T10:00',
    createdBy: 'a',
    updatedAt: 1,
    ...(categoryId ? { categoryId } : {}),
  });
  it('stats', () => {
    const s = groupStats([e('1', 9000, { a: 9000 }, 'dining'), e('2', 3000, { b: 3000 }, 'dining'), e('3', 1000, { b: 1000 }), { ...e('4', 500, { a: 500 }), currency: 'USD' }], 'AED', (k) => k.toUpperCase());
    expect(s.totalMinor).toBe(13000);
    expect(s.count).toBe(3);
    expect(s.paidBy).toEqual([
      { key: 'a', name: 'A', minor: 9000 },
      { key: 'b', name: 'B', minor: 4000 },
    ]);
    expect(s.byCategory).toEqual([
      { categoryId: 'dining', minor: 12000 },
      { categoryId: 'other', minor: 1000 },
    ]);
  });
  it('group look falls back to other', () => {
    expect(groupLook('trip').label).toBe('Trip');
    expect(groupLook(undefined).key).toBe('other');
  });
  it('expense sub line', () => {
    expect(expenseSub({ kind: 'expense', yourEffect: 6000, byName: 'You', currency: 'AED' })).toBe('You lent AED 60.00');
    expect(expenseSub({ kind: 'expense', yourEffect: -3000, byName: 'Ali', currency: 'AED' })).toBe('You borrowed AED 30.00');
    expect(expenseSub({ kind: 'expense', yourEffect: 0, byName: 'Ali', currency: 'AED' })).toBe('Not involved');
    expect(expenseSub({ kind: 'payment', yourEffect: 100, byName: 'Ali', currency: 'AED' })).toBe('You paid AED 1.00');
  });
});
