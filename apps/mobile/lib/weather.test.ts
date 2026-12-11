import { describe, expect, it } from 'vitest';
import { LEGS, SLEIGH, ridgeY, weatherAt } from './weather';

describe('christmas weather', () => {
  it('snows all night and takes turns in the day', () => {
    expect(weatherAt('2026-12-11T22:10')).toBe('snow');
    expect(weatherAt('2026-12-11T05:59')).toBe('snow');
    expect(weatherAt('2026-12-11T17:00')).toBe('snow');
    const day = ['08:00', '08:06', '08:12', '08:18'].map((t) => weatherAt(`2026-12-11T${t}`));
    expect(new Set(day).size).toBe(2);
    expect(day[0]).not.toBe(day[1]);
    expect(weatherAt('2026-12-11T08:01')).toBe(weatherAt('2026-12-11T08:05'));
  });

  it('keeps the ridge gentle and the drawing whole', () => {
    for (let x = 0; x <= 400; x += 20) expect(Math.abs(ridgeY(x, 400))).toBeLessThanOrEqual(21);
    expect(SLEIGH.every((s) => s.d.startsWith('M') && (s.fill || s.stroke))).toBe(true);
    expect(LEGS).toHaveLength(6);
  });
});
