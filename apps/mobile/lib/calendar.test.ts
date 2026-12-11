import { describe, expect, it } from 'vitest';
import { allowed, isIso, monthGrid, niceDate, quickDates } from './calendar';

describe('calendar', () => {
  it('lays a month out in Sunday-first weeks', () => {
    const dec = monthGrid(2026, 11);
    expect(dec[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(dec.flat().filter(Boolean)).toHaveLength(31);
    expect(dec.every((w) => w.length === 7)).toBe(true);
    expect(monthGrid(2028, 1).flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid(0, 0)).toEqual([]);
    expect(monthGrid(2026, 12)).toEqual([]);
  });

  it('writes dates for people', () => {
    expect(niceDate('2026-12-11')).toBe('Fri, 11 Dec 2026');
    expect(niceDate('2026-12-11', true)).toBe('Friday, 11 December 2026');
  });

  it('checks real dates and limits', () => {
    expect(isIso('2026-02-29')).toBe(false);
    expect(isIso('2028-02-29')).toBe(true);
    expect(isIso('11/12/2026')).toBe(false);
    expect(allowed('2026-12-11', '2026-12-01', '2026-12-11')).toBe(true);
    expect(allowed('2026-12-12', undefined, '2026-12-11')).toBe(false);
  });

  it('offers shortcuts that fit the limits', () => {
    expect(quickDates('2026-12-11', undefined, '2026-12-11').map((q) => q.label)).toEqual(['Today', 'Yesterday', 'A week ago', 'A month ago']);
    expect(quickDates('2026-12-11', '2026-12-11').map((q) => q.date)).toEqual(['2026-12-11', '2026-12-18', '2027-01-11', '2027-12-11']);
    expect(quickDates('2026-12-11').map((q) => q.label)).toEqual(['Today', 'Yesterday', 'In a week', 'In a month']);
    expect(quickDates('2026-12-11', '2026-12-09', '2026-12-11').map((q) => q.label)).toEqual(['Today', 'Yesterday']);
  });
});

describe('date words', () => {
  it('says how far a date is', async () => {
    const { dayMonthYear, timeUntil } = await import('./calendar');
    expect(dayMonthYear('2027-06-14')).toBe('14 Jun 2027');
    expect(timeUntil('2026-12-11', '2026-12-11')).toBe('today');
    expect(timeUntil('2026-12-11', '2026-12-14')).toBe('in 3 days');
    expect(timeUntil('2026-12-11', '2027-06-14')).toBe('in 6 months');
    expect(timeUntil('2026-12-11', '2028-02-11')).toBe('in 1 year 2 months');
    expect(timeUntil('2026-12-11', '2026-12-01')).toBe('10 days ago');
  });
});
