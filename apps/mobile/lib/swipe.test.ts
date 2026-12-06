import { describe, expect, it } from 'vitest';
import { isSideways, swipeTarget } from './swipe';

describe('tab swipe', () => {
  it('only takes clearly sideways drags', () => {
    expect(isSideways(40, 5)).toBe(true);
    expect(isSideways(40, 30)).toBe(false);
    expect(isSideways(10, 0)).toBe(false);
  });

  it('left goes to the next tab, right to the previous', () => {
    expect(swipeTarget(0, 6, -100, 0)).toBe(1);
    expect(swipeTarget(3, 6, 100, 0)).toBe(2);
  });

  it('a quick flick counts, a short slow drag does not', () => {
    expect(swipeTarget(2, 6, -40, -0.8)).toBe(3);
    expect(swipeTarget(2, 6, -40, -0.1)).toBe(2);
  });

  it('stops at the first and last tab', () => {
    expect(swipeTarget(0, 6, 100, 0)).toBe(0);
    expect(swipeTarget(5, 6, -100, 0)).toBe(5);
  });
});
