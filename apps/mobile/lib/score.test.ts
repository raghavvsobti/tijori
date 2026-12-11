import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { changeText, gradeOf, logScore, milestones, tijoriScore, weekChange } from './score';

const e = (day: string, minor: number, kind = 'expense', categoryId = 'groceries', currency = 'AED'): Entry =>
  ({ id: `${day}${minor}${kind}`, kind, categoryId, money: { minor: kind === 'income' ? minor : -minor, currency }, occurredAt: `${day}T10:00:00`, accountId: 'a' }) as unknown as Entry;
const today = '2026-12-11';

describe('tijoriScore', () => {
  it('has no score with nothing on record', () => {
    const s = tijoriScore({ entries: [], budgets: [], currency: 'AED', balanceMinor: 0, today });
    expect(s.value).toBeNull();
    expect(s.grade).toBe('Not enough yet');
    expect(s.parts.map((p) => p.points)).toEqual([null, null, null, null]);
  });
  it('gives full marks to a saver with budgets inside and a deep cushion', () => {
    const entries = [e('2026-12-01', 1_000_000, 'income', 'salary'), e('2026-12-03', 20_000), e('2026-12-05', 20_000), e('2026-12-08', 20_000)];
    const s = tijoriScore({ entries, budgets: [{ categoryId: 'groceries', currency: 'AED', limitMinor: 100_000 }], currency: 'AED', balanceMinor: 5_000_000, today });
    expect(s.parts.map((p) => p.points)).toEqual([25, 25, 25, 25]);
    expect(s.value).toBe(100);
    expect(s.grade).toBe('Strong');
    expect(s.parts.every((p) => p.tip === '')).toBe(true);
  });
  it('scores only the parts it can judge', () => {
    const s = tijoriScore({ entries: [e('2026-12-10', 30_000), e('2026-12-09', 30_000)], budgets: [], currency: 'AED', balanceMinor: 60_000, today });
    const byId = Object.fromEntries(s.parts.map((p) => [p.id, p.points]));
    expect(byId).toEqual({ saving: null, budgets: null, steady: 25, cushion: 4 });
    expect(s.value).toBe(58);
    expect(s.parts[3]!.line).toBe('Your balance covers about 1 month at this pace.');
  });
  it('marks down overspending and a broken budget', () => {
    const entries = [e('2026-12-01', 100_000, 'income', 'salary'), e('2026-12-03', 150_000)];
    const s = tijoriScore({ entries, budgets: [{ categoryId: 'groceries', currency: 'AED', limitMinor: 100_000 }], currency: 'AED', balanceMinor: 0, today });
    expect(s.parts[0]).toMatchObject({ points: 0, line: 'You spent 50% more than came in over 30 days.' });
    expect(s.parts[1]).toMatchObject({ points: 0, line: '0 of 1 budget inside the limit.' });
    expect(s.parts[3]!.points).toBe(0);
  });
  it('names the grades', () => {
    expect([90, 72, 55, 35, 10].map(gradeOf)).toEqual(['Strong', 'Good', 'Fair', 'Needs care', 'At risk']);
  });
});

describe('milestones', () => {
  it('puts reached ones first', () => {
    const entries = [e('2026-12-01', 1_000_000, 'income', 'salary'), e('2026-12-03', 20_000)];
    const list = milestones({ entries, budgets: [{ categoryId: 'groceries', currency: 'AED', limitMinor: 100_000 }], currency: 'AED', balanceMinor: 200_000, today });
    const done = list.filter((m) => m.done).map((m) => m.id);
    expect(done).toEqual(['first', 'budget', 'inside', 'week', 'fortnight', 'quiet', 'three', 'six']);
    expect(list[list.length - 1]!.id).toBe('fifty');
  });
  it('starts empty', () => {
    expect(milestones({ entries: [], budgets: [], currency: 'AED', balanceMinor: 0, today }).every((m) => !m.done)).toBe(true);
  });
});

describe('score log', () => {
  it('notes one score a day and forgets old days', () => {
    const log = logScore({ AED: { '2026-09-01': 40, '2026-12-01': 70 } }, 'AED', today, 82);
    expect(log).toEqual({ AED: { '2026-12-01': 70, '2026-12-11': 82 } });
    expect(logScore(log, 'AED', today, 82)).toBe(log);
    expect(logScore(log, 'AED', today, null)).toBe(log);
    expect(logScore(log, 'INR', today, 5).INR).toEqual({ '2026-12-11': 5 });
  });
  it('compares with a week back', () => {
    const log = { AED: { '2026-12-01': 70, '2026-12-04': 75, '2026-12-09': 90 } };
    expect(weekChange(log, 'AED', today, 82)).toBe(7);
    expect(weekChange(log, 'INR', today, 82)).toBeNull();
    expect(weekChange({ AED: { '2026-12-09': 90 } }, 'AED', today, 82)).toBeNull();
    expect(weekChange(log, 'AED', today, null)).toBeNull();
    expect([7, -3, 0, null].map(changeText)).toEqual(['Up 7 from last week', 'Down 3 from last week', 'Same as last week', '']);
  });
});
