import { describe, expect, it } from 'vitest';
import { anEntry } from '@tijori/test-kit';
import { accountBalances, addMove, expectedByNow, planLine, goalProgress, goalStatus, goalView, linkedMinor, loggedMinor, monthYear, monthlyNeeded, monthsLeft, projectedCompletion, savedMinor, type Goal } from './goals';
import type { Deposit } from './investments';

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  name: 'New car',
  currency: 'AED',
  targetMinor: 60_000_00,
  targetOn: '2027-12-01',
  startOn: '2026-12-01',
  moves: [],
  ...over,
});
const mv = (on: string, minor: number) => ({ id: `${on}-${minor}`, on, minor });

describe('saved amount', () => {
  it('sums the log and never goes below zero', () => {
    const g = goal({ moves: [mv('2026-12-01', 5_000_00), mv('2026-12-05', -1_000_00)] });
    expect(loggedMinor(g)).toBe(4_000_00);
    expect(savedMinor(g)).toBe(4_000_00);
    expect(savedMinor(goal({ moves: [mv('2026-12-01', -10)] }))).toBe(0);
    expect(savedMinor(g, 9_000_00)).toBe(9_000_00);
  });

  it('reads a linked deposit or account in the same currency only', () => {
    const fd: Deposit = { id: 'd1', bank: 'Liv', kind: 'FD', type: 'Local', currency: 'AED', amountMinor: 20_000_00, ratePct: 4, startOn: '2026-01-01', termMonths: 12, autoRenew: false, remindDays: 7 };
    const bal = { a1: { minor: 7_500_00, currency: 'AED' as const }, a2: { minor: 1_00, currency: 'INR' as const } };
    expect(linkedMinor(goal({ link: { kind: 'deposit', id: 'd1' } }), [fd], bal, '2026-12-07')).toBe(20_000_00);
    expect(linkedMinor(goal({ link: { kind: 'deposit', id: 'gone' } }), [fd], bal, '2026-12-07')).toBeNull();
    expect(linkedMinor(goal({ link: { kind: 'deposit', id: 'd1' }, currency: 'INR' }), [fd], bal, '2026-12-07')).toBeNull();
    expect(linkedMinor(goal({ link: { kind: 'account', id: 'a1' } }), [], bal, '2026-12-07')).toBe(7_500_00);
    expect(linkedMinor(goal({ link: { kind: 'account', id: 'a2' } }), [], bal, '2026-12-07')).toBeNull();
    expect(linkedMinor(goal(), [fd], bal, '2026-12-07')).toBeNull();
  });
});

describe('progress and plan', () => {
  it('gives percent and what is left, 100 only when done', () => {
    expect(goalProgress(15_000_00, 60_000_00)).toEqual({ pct: 25, leftMinor: 45_000_00, done: false });
    expect(goalProgress(59_999_99, 60_000_00).pct).toBe(99);
    expect(goalProgress(70_000_00, 60_000_00)).toEqual({ pct: 100, leftMinor: 0, done: true });
    expect(goalProgress(10, 0)).toEqual({ pct: 0, leftMinor: 0, done: false });
  });

  it('counts calendar months left, a part month as one', () => {
    expect(monthsLeft('2026-12-07', '2027-12-07')).toBe(12);
    expect(monthsLeft('2026-12-07', '2027-12-08')).toBe(13);
    expect(monthsLeft('2026-12-07', '2026-12-20')).toBe(1);
    expect(monthsLeft('2026-12-07', '2026-12-07')).toBe(0);
    expect(monthsLeft('2026-12-07', '2025-01-01')).toBe(0);
  });

  it('works out the monthly amount, rounded up to a whole unit', () => {
    expect(monthlyNeeded(goal(), 0, '2026-12-01')).toBe(5_000_00);
    expect(monthlyNeeded(goal(), 10_00, '2026-12-01')).toBe(4_999_00 + 100);
    expect(monthlyNeeded(goal({ targetOn: undefined as unknown as string }), 0, '2026-12-01')).toBeNull();
    expect(monthlyNeeded(goal(), 60_000_00, '2026-12-01')).toBe(0);
    expect(monthlyNeeded(goal(), 50_000_00, '2028-01-01')).toBe(10_000_00);
  });

  it('checks on track against a straight line from the start', () => {
    expect(expectedByNow(goal(), '2027-06-01')).toBe(Math.round((60_000_00 * 182) / 365));
    expect(expectedByNow(goal({ targetOn: '2026-11-01' }), '2027-06-01')).toBe(60_000_00);
    expect(expectedByNow(goal({ targetOn: undefined as unknown as string }), '2027-06-01')).toBeNull();
    expect(goalStatus(goal(), 30_000_00, '2027-06-01')).toEqual({ kind: 'on-track' });
    expect(goalStatus(goal(), 29_800_00, '2027-06-01')).toEqual({ kind: 'on-track' });
    expect(goalStatus(goal(), 20_000_00, '2027-06-01')).toEqual({ kind: 'behind', byMinor: expectedByNow(goal(), '2027-06-01')! - 20_000_00 });
    expect(goalStatus(goal(), 60_000_00, '2027-06-01')).toEqual({ kind: 'done' });
    expect(goalStatus(goal({ targetOn: undefined as unknown as string }), 1, '2027-06-01')).toEqual({ kind: 'no-date' });
    expect(goalStatus(goal(), 0, '2026-12-01')).toEqual({ kind: 'on-track' });
  });

  it('projects the finish date at the pace so far', () => {
    expect(projectedCompletion(goal(), 0, '2027-06-01')).toBeNull();
    expect(projectedCompletion(goal(), 60_000_00, '2027-06-01')).toBe('2027-06-01');
    // 6 months in, 18,000 saved: 3,000 a month, 42,000 left, 14 months.
    expect(projectedCompletion(goal(), 18_000_00, '2027-06-01')).toBe('2028-08-01');
    // Started today: pace counts at least one month.
    expect(projectedCompletion(goal(), 30_000_00, '2026-12-01')).toBe('2027-01-01');
  });

  it('bundles a card view', () => {
    const v = goalView(goal({ moves: [mv('2026-12-01', 12_000_00)] }), null, '2026-12-01');
    expect(v).toEqual({ saved: 12_000_00, pct: 20, leftMinor: 48_000_00, status: { kind: 'on-track' }, monthly: 4_000_00, projected: '2027-04-01' });
  });

  it('formats month and year', () => {
    expect(monthYear('2028-03-15')).toBe('Mar 2028');
  });
});

describe('log', () => {
  it('adds and takes out, capping a take-out at what the log holds', () => {
    let g = addMove(goal(), mv('2026-12-05', 3_000_00));
    g = addMove(g, mv('2026-12-01', 1_000_00));
    expect(g.moves.map((m) => m.on)).toEqual(['2026-12-01', '2026-12-05']);
    g = addMove(g, { id: 'x', on: '2026-12-06', minor: -9_000_00 });
    expect(g.moves.at(-1)!.minor).toBe(-4_000_00);
    expect(loggedMinor(g)).toBe(0);
    expect(addMove(g, { id: 'y', on: '2026-12-07', minor: -1 })).toBe(g);
  });
});

describe('card text and balances', () => {
  it('writes the plan line', () => {
    const today = '2026-12-01';
    const line = (g: Goal, saved: number) => planLine(g, goalView(g, saved, today), today);
    expect(line(goal(), 0)).toBe('AED 5,000.00 a month to reach it by Dec 2027');
    expect(line(goal(), 60_000_00)).toBe('You reached this goal');
    expect(line(goal({ targetOn: '2026-11-01' }), 10_000_00)).toBe('AED 50,000.00 to go. The date has passed');
    expect(line(goal({ targetOn: undefined as unknown as string }), 0)).toBe('Add a target date to get a monthly plan');
    expect(line(goal({ targetOn: undefined as unknown as string, startOn: '2026-10-01' }), 20_000_00)).toBe('At this pace you get there by May 2027');
  });

  it('reads account balances by id', () => {
    const acc = { id: 'a1', profileId: 'me', currency: 'AED' as const, kind: 'bank' as const, institution: 'Liv', smsSenders: [] };
    const entries = [anEntry({ accountId: 'a1', amount: 5_000_00, occurredAt: '2026-11-01T10:00' }), anEntry({ accountId: 'a1', amount: -1_000_00, occurredAt: '2026-11-02T10:00' })];
    expect(accountBalances([acc], entries, '2026-12-01T00:00:59')).toEqual({ a1: { minor: 4_000_00, currency: 'AED' } });
  });
});
