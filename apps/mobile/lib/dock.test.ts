import { describe, expect, it } from 'vitest';
import { countVisit, dockPages, togglePin } from './dock';

const ALL = ['activity', 'flow', 'budgets', 'invest', 'wealth', 'byaaz', 'insights', 'docs', 'settings'];

describe('dockPages', () => {
  it('starts with Activity, Budgets and Net worth', () => {
    expect(dockPages(ALL, [], {})).toEqual(['activity', 'budgets', 'wealth']);
  });
  it('keeps the starters after a visit or two elsewhere', () => {
    expect(dockPages(ALL, [], { byaaz: 2, docs: 3 })).toEqual(['activity', 'budgets', 'wealth']);
  });
  it('gives a slot to a page opened a lot', () => {
    expect(dockPages(ALL, [], { byaaz: 9, activity: 5, wealth: 1 })).toEqual(['activity', 'wealth', 'byaaz']);
  });
  it('never gives Settings a slot by itself, but a pin does', () => {
    expect(dockPages(ALL, [], { settings: 50 })).not.toContain('settings');
    expect(dockPages(ALL, ['settings'], {})).toEqual(['activity', 'budgets', 'settings']);
  });
  it('puts pins first and fills the rest by use, in page order', () => {
    expect(dockPages(ALL, ['docs', 'invest'], { byaaz: 20 })).toEqual(['invest', 'byaaz', 'docs']);
    expect(dockPages(ALL, ['docs', 'invest', 'flow'], { byaaz: 20 })).toEqual(['flow', 'invest', 'docs']);
  });
  it('ignores pins it does not know and repeats', () => {
    expect(dockPages(ALL, ['gone', 'docs', 'docs'], {})).toEqual(['activity', 'budgets', 'docs']);
  });
});

describe('togglePin', () => {
  it('pins, unpins and drops the oldest of four', () => {
    expect(togglePin([], 'docs')).toEqual(['docs']);
    expect(togglePin(['docs', 'flow'], 'docs')).toEqual(['flow']);
    expect(togglePin(['a', 'b', 'c'], 'd')).toEqual(['b', 'c', 'd']);
  });
});

describe('countVisit', () => {
  it('counts, and halves everything past 200', () => {
    expect(countVisit({}, 'docs')).toEqual({ docs: 1 });
    expect(countVisit({ docs: 200, flow: 9 }, 'docs')).toEqual({ docs: 100, flow: 4 });
  });
});
