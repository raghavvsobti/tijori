import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Entry } from '@tijori/core';
import { shiftMonth, wrapSlides, wrapStats } from './wrap';

let n = 0;
const e = (kind: Entry['kind'], minor: number, day: string, over: Partial<Entry> = {}): Entry => ({ id: `w${++n}`, accountId: 'a', kind, money: { minor, currency: 'AED' }, occurredAt: `${day}T10:00`, source: 'sms', ...over });

describe('month wrap', () => {
  const entries = [
    e('income', 1000000, '2026-12-01', { categoryId: 'salary' }),
    e('expense', -370000, '2026-12-01', { merchant: 'Landlord', categoryId: 'bills' }),
    e('expense', -15730, '2026-12-03', { categoryId: 'fuel' }),
    e('expense', -3035, '2026-12-08', { categoryId: 'dining' }),
    e('transfer', -200000, '2026-12-10', { categoryId: 'own-transfer' }),
    e('expense', -200000, '2026-11-15', { categoryId: 'bills' }),
  ];
  const s = wrapStats(entries, DEFAULT_CATEGORIES, 'AED', '2026-12', '2026-12-10');

  it('counts spending only, never transfers', () => {
    expect(s).toMatchObject({ spentMinor: 388765, prevSpentMinor: 200000, inMinor: 1000000, count: 3, days: 10, noSpendDays: 7, longestRun: 4 });
    expect(s.top).toEqual({ name: 'Bills', minor: 370000, pct: 95 });
    expect(s.biggest).toEqual({ title: 'Landlord', minor: 370000, day: '2026-12-01' });
  });
  it('tells it as slides', () => {
    const slides = wrapSlides(s, 'AED', '2026-12');
    expect(slides.map((x) => x.key)).toEqual(['cover', 'spent', 'top', 'biggest', 'quiet', 'kept']);
    expect(slides[1]!.line).toBe('94% more than the month before.');
    expect(slides[4]!.big).toBe('7 of 10');
    expect(slides[5]!.line).toContain('61% of the');
  });
  it('an empty month is one quiet cover', () => {
    expect(wrapSlides(wrapStats([], DEFAULT_CATEGORIES, 'AED', '2026-12', '2026-12-10'), 'AED', '2026-12')).toHaveLength(1);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});
