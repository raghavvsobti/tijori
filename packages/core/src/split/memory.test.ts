import { describe, expect, it } from 'vitest';
import { suggestAutoSplit, type AutoSplitGroup } from './auto';
import { findSplitHabit, merchantKey, type SplitHistoryItem } from './memory';

const h = (merchant: string, groupId: string, at: string, extra: Partial<SplitHistoryItem> = {}): SplitHistoryItem => ({ groupId, memberIds: ['me', 'ali', 'sara'], splitType: 'equal', merchant, categoryId: 'dining', at, ...extra });
const names = { group: (id: string) => ({ flat: 'Flat 4B', trip: 'Goa trip' })[id] ?? '' };

describe('merchantKey', () => {
  it('finds the shop in messy names', () => {
    expect(merchantKey('STARBUCKS #123 DUBAI')).toBe('starbucks');
    expect(merchantKey('Starbucks Coffee')).toBe('starbucks');
    expect(merchantKey('Al Safadi Restaurant LLC')).toBe('al safadi');
    expect(merchantKey('  ')).toBe('');
    expect(merchantKey(undefined)).toBe('');
  });
});

describe('findSplitHabit', () => {
  it('learns the group and split type used at a shop', () => {
    const history = [h('Starbucks Coffee', 'flat', '2026-12-01T10:00'), h('STARBUCKS #9', 'flat', '2026-12-08T10:00'), h('Starbucks', 'flat', '2026-12-15T10:00'), h('Zuma', 'trip', '2026-12-10T10:00')];
    const s = findSplitHabit({ merchant: 'Starbucks Mall', at: '2026-12-20T09:00' }, history, names)!;
    expect(s).toMatchObject({ groupId: 'flat', memberIds: ['ali', 'me', 'sara'], splitType: 'equal', basis: 'merchant', times: 3 });
    expect(s.reason).toBe('You split Starbucks Mall with Flat 4B 3 times before.');
    expect(s.confidence).toBeGreaterThan(0.8);
  });

  it('is less sure when you did it different ways or rarely split there', () => {
    const mixed = [h('Zuma', 'flat', '2026-12-01T10:00'), h('Zuma', 'trip', '2026-12-02T10:00'), h('Zuma', 'flat', '2026-12-03T10:00', { splitType: 'shares' })];
    const a = findSplitHabit({ merchant: 'Zuma', at: '2026-12-04T10:00' }, mixed)!;
    expect(a.confidence).toBeLessThan(0.4);
    const same = [h('Zuma', 'flat', '2026-12-01T10:00'), h('Zuma', 'flat', '2026-12-02T10:00')];
    const sure = findSplitHabit({ merchant: 'Zuma', at: '2026-12-04T10:00' }, same)!;
    const rare = findSplitHabit({ merchant: 'Zuma', at: '2026-12-04T10:00', seenAtMerchant: 20 }, same)!;
    expect(rare.confidence).toBeLessThan(sure.confidence);
    expect(sure.reason).toBe('You split Zuma with this group twice before.');
  });

  it('newer habits win over old ones', () => {
    const history = [h('Zuma', 'trip', '2025-01-01T10:00'), h('Zuma', 'trip', '2025-01-02T10:00'), h('Zuma', 'flat', '2026-12-01T10:00')];
    expect(findSplitHabit({ merchant: 'Zuma', at: '2026-12-04T10:00' }, history)!.groupId).toBe('flat');
  });

  it('falls back to the category after three bills, and says so', () => {
    const history = [h('A', 'flat', '2026-12-01T10:00'), h('B', 'flat', '2026-12-02T10:00'), h('C', 'flat', '2026-12-03T10:00')];
    const s = findSplitHabit({ merchant: 'New place', categoryId: 'dining' }, history, { ...names, category: () => 'Dining' })!;
    expect(s).toMatchObject({ basis: 'category', groupId: 'flat', reason: 'You often split Dining with Flat 4B.' });
    expect(findSplitHabit({ categoryId: 'dining' }, history.slice(0, 2))).toBeNull();
    expect(findSplitHabit({ categoryId: 'dining' }, history)!.reason).toBe('You often split dining with this group.');
  });

  it('nothing to learn from', () => {
    expect(findSplitHabit({ merchant: 'Zuma' }, [])).toBeNull();
    expect(findSplitHabit({}, [h('Zuma', 'flat', '2026-12-01T10:00')])).toBeNull();
  });

  it('says once for one bill', () => {
    expect(findSplitHabit({ merchant: 'Zuma' }, [h('Zuma', 'flat', '2026-12-01T10:00')])!.reason).toBe('You split Zuma with this group once before.');
  });
});

describe('suggestAutoSplit', () => {
  const groups: AutoSplitGroup[] = [
    { id: 'flat', name: 'Flat 4B', kind: 'group', memberIds: ['me', 'ali', 'sara'] },
    { id: 'trip', name: 'Goa trip', kind: 'group', memberIds: ['me', 'ali', 'raj'], startsOn: '2026-12-18', endsOn: '2026-12-24' },
    { id: 'old', name: 'Old', kind: 'group', memberIds: ['me', 'x'], archived: true },
  ];
  const spend = (merchant: string, minor = -12000, categoryId: string | undefined = 'dining', occurredAt = '2026-12-10T20:00') => ({ merchant, money: { minor, currency: 'AED' as const }, ...(categoryId ? { categoryId } : {}), occurredAt });
  const history = [
    h('Starbucks', 'flat', '2026-12-01T10:00'),
    h('Starbucks', 'flat', '2026-12-05T10:00'),
    h('Lulu', 'old', '2026-12-01T10:00', { categoryId: 'groceries' }),
    h('Lulu', 'old', '2026-12-02T10:00', { categoryId: 'groceries' }),
  ];

  it('suggests the usual group at a known shop', () => {
    const s = suggestAutoSplit(spend('STARBUCKS 22'), { history, groups })!;
    expect(s).toMatchObject({ groupId: 'flat', splitType: 'equal', basis: 'merchant' });
    expect(s.reason).toBe('You split STARBUCKS 22 with Flat 4B twice before.');
  });

  it('leaves one-off shops, income, small spends and archived groups alone', () => {
    expect(suggestAutoSplit(spend('Ikea', -50000, 'shopping'), { history, groups })).toBeNull();
    expect(suggestAutoSplit(spend('Starbucks', 12000), { history, groups })).toBeNull();
    expect(suggestAutoSplit(spend('Starbucks', -300), { history, groups })).toBeNull();
    expect(suggestAutoSplit(spend('Lulu', -9000, 'groceries'), { history, groups })).toBeNull();
    // split once only: not a pattern yet
    expect(suggestAutoSplit(spend('Zuma'), { history: [h('Zuma', 'flat', '2026-12-01T10:00')], groups })).toBeNull();
  });

  it('is quieter for a shop you rarely split at', () => {
    const past = Array.from({ length: 30 }, () => 'Starbucks');
    expect(suggestAutoSplit(spend('Starbucks'), { history, groups, pastMerchants: past, minConfidence: 0.6 })).toBeNull();
  });

  it('suggests the trip that is on now for travel and food', () => {
    const s = suggestAutoSplit(spend('Beach shack', -8000, 'dining', '2026-12-20T13:00'), { history, groups })!;
    expect(s).toMatchObject({ groupId: 'trip', basis: 'trip', memberIds: ['me', 'ali', 'raj'], splitType: 'equal' });
    expect(s.reason).toBe('You are on Goa trip now. Split this with the group?');
    expect(suggestAutoSplit(spend('Beach shack', -8000, undefined, '2026-12-20T13:00'), { history, groups })!.basis).toBe('trip');
    expect(suggestAutoSplit(spend('Phone shop', -8000, 'shopping', '2026-12-20T13:00'), { history, groups })).toBeNull();
  });

  it('uses a category habit for split-friendly categories', () => {
    const hist = [h('A', 'flat', '2026-12-01T10:00'), h('B', 'flat', '2026-12-02T10:00'), h('C', 'flat', '2026-12-03T10:00'), h('D', 'flat', '2026-12-04T10:00')];
    const s = suggestAutoSplit(spend('New cafe'), { history: hist, groups, categoryName: () => 'Dining' })!;
    expect(s).toMatchObject({ groupId: 'flat', basis: 'category', reason: 'You often split Dining with Flat 4B.' });
    expect(suggestAutoSplit(spend('New cafe', -12000, 'shopping'), { history: hist.map((x) => ({ ...x, categoryId: 'shopping' })), groups })).toBeNull();
  });
});
