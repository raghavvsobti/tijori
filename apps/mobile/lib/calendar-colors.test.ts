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
