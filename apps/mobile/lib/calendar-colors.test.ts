import { describe, expect, it } from 'vitest';
import { cleanColors, normalizeHex, withColor } from './calendar-colors';

describe('calendar colours', () => {
  it('reads short and long hex codes', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC');
    expect(normalizeHex('e5484d')).toBe('#E5484D');
    expect(normalizeHex(' #0a84ff ')).toBe('#0A84FF');
    expect(normalizeHex('red')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
  });

  it('drops bad stored values', () => {
    expect(cleanColors(null)).toEqual({});
    expect(cleanColors({ out: '#e5484d', in: 'nope', both: 5, today: '0af', extra: '#fff' })).toEqual({ out: '#E5484D', today: '#00AAFF' });
  });

  it('sets and resets one colour', () => {
    const a = withColor({}, 'out', '#30a46c');
    expect(a).toEqual({ out: '#30A46C' });
    expect(withColor(a, 'in', 'blue')).toEqual(a);
    expect(withColor(a, 'out', null)).toEqual({});
  });
});

import { bandOf, cleanScale, limitsFor } from './calendar-colors';

describe('calendar scale', () => {
  it('puts a day in a band', () => {
    expect(bandOf(0, 25, 50)).toBe(0);
    expect(bandOf(1, 25, 50)).toBe(1);
    expect(bandOf(25, 25, 50)).toBe(1);
    expect(bandOf(26, 25, 50)).toBe(2);
    expect(bandOf(50, 25, 50)).toBe(2);
    expect(bandOf(51, 25, 50)).toBe(3);
  });

  it('cleans what was stored and falls back to defaults', () => {
    const s = cleanScale({ on: true, colors: ['#111', 'x', '#222222', 5], limits: { AED: [20, 40], USD: [9, 3] } });
    expect(s.on).toBe(true);
    expect(s.colors).toEqual(['#111111', '#30A46C', '#222222', '#9B1C1F']);
    expect(limitsFor(s, 'AED')).toEqual([20, 40]);
    expect(limitsFor(s, 'USD')).toEqual([10, 30]);
    expect(cleanScale(null).on).toBe(false);
  });
});

import { isDarkColor } from './calendar-colors';
describe('text on a colour', () => {
  it('picks white on dark and dark on light', () => {
    expect(isDarkColor('#1E7B4F')).toBe(true);
    expect(isDarkColor('#9B1C1F')).toBe(true);
    expect(isDarkColor('#7DD3A8')).toBe(false);
    expect(isDarkColor('#FFB224')).toBe(false);
  });
});

import { bothBand } from './calendar-colors';
describe('both view', () => {
  it('goes green, red or yellow by which side is bigger', () => {
    expect(bothBand(500, 100)).toBe(0);
    expect(bothBand(100, 500)).toBe(1);
    expect(bothBand(0, 0)).toBe(2);
    expect(bothBand(300, 300)).toBe(2);
  });
  it('turns on by default and reads stored colours', () => {
    const s = cleanScale({ bothColors: ['#111', 'x'] });
    expect(s.bothOn).toBe(true);
    expect(s.bothColors).toEqual(['#111111', '#E5484D', '#FFB224']);
    expect(cleanScale({ bothOn: false }).bothOn).toBe(false);
  });
});
