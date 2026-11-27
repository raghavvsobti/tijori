import { describe, expect, it } from 'vitest';
import { money } from '../money/money';
import { addDays, addMonths, daysBetween, daysInMonth, minutesBetween, monthOf } from './time';
import { dayOf, isEarning, isSpending, type Entry } from './types';

const entry = (kind: Entry['kind'], minor: number): Entry => ({
  id: 'e',
  accountId: 'a',
  kind,
  money: money(minor, 'AED'),
  occurredAt: '2026-11-27T14:05',
  source: 'manual',
});

describe('time helpers (never read the clock)', () => {
  it('counts minutes and days between ISO values', () => {
    expect(minutesBetween('2026-11-27T14:05', '2026-11-27T14:15')).toBe(10);
    expect(daysBetween('2026-11-27', '2026-12-14')).toBe(17);
  });

  it('adds days across a month boundary', () => {
    expect(addDays('2026-11-29', 3)).toBe('2026-12-02');
    expect(addDays('2026-12-18', -3)).toBe('2026-12-15');
  });

  it('adds months and clamps to the last day of shorter months', () => {
    expect(addMonths('2025-12-14', 12)).toBe('2026-12-14');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  it('knows month lengths, including leap years', () => {
    expect(daysInMonth(2026, 11)).toBe(30);
    expect(daysInMonth(2028, 2)).toBe(29);
  });

  it('extracts month and day', () => {
    expect(monthOf('2026-11-27T14:05')).toBe('2026-11');
    expect(dayOf('2026-11-27T14:05')).toBe('2026-11-27');
  });
});

describe('entry classification', () => {
  it('counts only negative expenses as spending', () => {
    expect(isSpending(entry('expense', -100))).toBe(true);
    expect(isSpending(entry('transfer', -100))).toBe(false);
    expect(isSpending(entry('investment', -100))).toBe(false);
  });

  it('counts only positive income as earning', () => {
    expect(isEarning(entry('income', 100))).toBe(true);
    expect(isEarning(entry('opening', 100))).toBe(false);
    expect(isEarning(entry('refund', 100))).toBe(false);
  });
});
