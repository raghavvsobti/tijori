import { describe, expect, it } from 'vitest';
import { LEGS, SLEIGH, TREE, TREE_LIGHTS, lightString, ridgeY, weatherAt } from './weather';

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

  it('hangs a string of lights across the page in two even sets, and dresses the tree', () => {
    const s = lightString(390, 100);
    expect(s.wire.startsWith('M0 100Q46 118 92 100')).toBe(true);
    expect(Math.abs(s.sets[0].length - s.sets[1].length)).toBeLessThanOrEqual(1);
    expect([...s.sets[0], ...s.sets[1]].every((b) => b.x > 0 && b.x < 390 && b.y >= 100 && b.y <= 125)).toBe(true);
    expect(TREE.every((p) => p.fill || p.stroke)).toBe(true);
    expect(TREE_LIGHTS[0]).toHaveLength(TREE_LIGHTS[1].length);
  });
});
