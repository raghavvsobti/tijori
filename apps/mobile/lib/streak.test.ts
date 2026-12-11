import { describe, expect, it } from 'vitest';
import type { Entry } from '@tijori/core';
import { dayStrip, streakLine } from './streak';

const spend = (day: string, minor: number, kind = 'expense', currency = 'AED'): Entry => ({ id: `${day}-${minor}`, kind, money: { minor: -minor, currency }, occurredAt: `${day}T10:00:00`, accountId: 'a' }) as unknown as Entry;

describe('dayStrip', () => {
  it('is null when nothing was spent in the window', () => {
    expect(dayStrip([], 'AED', '2026-12-11', 5000)).toBeNull();
    expect(dayStrip([spend('2026-11-01', 900)], 'AED', '2026-12-11', 5000)).toBeNull();
  });
  it('marks quiet, fine and over days against the budget', () => {
    const s = dayStrip([spend('2026-12-11', 3000), spend('2026-12-10', 9000), spend('2026-12-10', 500), spend('2026-12-08', 5000), spend('2026-12-09', 4000, 'expense', 'INR')], 'AED', '2026-12-11', 5000)!;
    expect(s.days).toHaveLength(14);
    expect(s.days[13]).toMatchObject({ key: '2026-12-11', mark: 'under', today: true, spentMinor: 3000 });
    expect(s.days[12]).toMatchObject({ mark: 'over', spentMinor: 9500 });
    expect(s.days[11]!.mark).toBe('none');
    expect(s.days[10]!.mark).toBe('under');
    expect(s.streak).toBe(1);
    expect(s.quiet).toBe(11);
    expect(streakLine(s)).toBe('1 day in a row inside your daily amount.');
  });
  it('leaves transfers out', () => {
    expect(dayStrip([spend('2026-12-11', 3000, 'transfer')], 'AED', '2026-12-11', 5000)).toBeNull();
  });
  it('finds its own cap without a budget', () => {
    const s = dayStrip([spend('2026-12-11', 10000), spend('2026-12-10', 2000), spend('2026-12-09', 2000)], 'AED', '2026-12-11', null)!;
    expect(s.capMinor).toBe(3000);
    expect(s.days[13]!.mark).toBe('over');
    expect(s.streak).toBe(0);
    expect(streakLine(s)).toContain('Today went over');
  });
  it('says so when every day held', () => {
    const s = dayStrip([spend('2026-12-05', 100)], 'AED', '2026-12-11', 5000)!;
    expect(s.streak).toBe(14);
    expect(streakLine(s)).toBe('All 14 days inside your daily amount.');
  });
});
