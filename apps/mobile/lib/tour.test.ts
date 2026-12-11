import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDE, TIPS, TOUR, nextTip, searchGuide, tipsLeft } from './tour';
import { ICONS } from './theme';

const app = join(__dirname, '..', 'app');
const routeExists = (href: string) => {
  if (href === '/') return true;
  const name = href.replace(/^\//, '');
  return existsSync(join(app, `${name}.tsx`)) || existsSync(join(app, '(tabs)', `${name}.tsx`));
};

describe('tour', () => {
  it('has unique slides, each with three points and a real icon', () => {
    expect(new Set(TOUR.map((s) => s.id)).size).toBe(TOUR.length);
    for (const s of TOUR) {
      expect(s.points).toHaveLength(3);
      for (const pt of s.points) expect(ICONS[pt.icon]).toBeTruthy();
    }
  });
});

describe('guide', () => {
  const topics = GUIDE.flatMap((s) => s.topics);
  it('has unique topic ids across every section', () => {
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length);
    expect(new Set(GUIDE.map((s) => s.id)).size).toBe(GUIDE.length);
  });
  it('only links to pages that exist', () => {
    for (const t of topics) if (t.href) expect(routeExists(t.href), `${t.id} -> ${t.href}`).toBe(true);
    for (const t of TIPS) if (t.action?.href) expect(routeExists(t.action.href), t.id).toBe(true);
  });
  it('gives every topic steps, and a button label when it opens something', () => {
    for (const t of topics) {
      expect(t.steps.length, t.id).toBeGreaterThan(0);
      expect(ICONS[t.icon], t.id).toBeTruthy();
      if (t.href || t.markets) expect(t.open, t.id).toBeTruthy();
    }
  });
  it('searches titles, lines and steps, and needs every word', () => {
    expect(searchGuide('')).toBe(GUIDE);
    expect(searchGuide('gold').flatMap((s) => s.topics.map((t) => t.id))).toEqual(expect.arrayContaining(['assets', 'drawer']));
    expect(searchGuide('card bill').flatMap((s) => s.topics.map((t) => t.id))).toContain('cardbill');
    expect(searchGuide('WIDGET')[0]?.topics.map((t) => t.id)).toContain('widgets');
    expect(searchGuide('zzzz')).toEqual([]);
  });
});

describe('tips', () => {
  it('starts with the tour, and skips it once the tour was seen', () => {
    expect(nextTip([], false, false)?.id).toBe('tour');
    expect(nextTip([], true, false)?.id).toBe('markets');
  });
  it('moves on as tips are seen and ends', () => {
    expect(nextTip(['tour', 'markets'], false, false)?.id).toBe('safe');
    expect(
      nextTip(
        TIPS.map((t) => t.id),
        false,
        false,
      ),
    ).toBeNull();
    expect(nextTip([], false, true)).toBeNull();
  });
  it('counts what is left', () => {
    expect(tipsLeft([], false)).toBe(TIPS.length);
    expect(tipsLeft(['markets'], true)).toBe(TIPS.length - 2);
  });
});
