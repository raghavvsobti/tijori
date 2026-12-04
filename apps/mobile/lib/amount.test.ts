import { describe, expect, it } from 'vitest';
import { tryParseAmount } from './amount';

describe('tryParseAmount', () => {
  it.each([
    ['3,215', 321_500],
    ['1,50,000', 15_000_000],
    ['95.5', 9_550],
    ['0', 0],
  ])('reads %s', (text, minor) => {
    expect(tryParseAmount(text, 'AED')?.minor).toBe(minor);
  });

  it.each(['', '   ', 'abc', '12.345', '-5'])('returns null for %j', (text) => {
    expect(tryParseAmount(text, 'AED')).toBeNull();
  });
});
