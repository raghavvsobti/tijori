import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  CurrencyMismatchError,
  add,
  allocate,
  formatMoney,
  isZero,
  money,
  negate,
  parseAmount,
  subtract,
  sum,
} from './money';

describe('money', () => {
  it('stores amounts as integer minor units', () => {
    expect(money(14230, 'AED')).toEqual({ minor: 14230, currency: 'AED' });
  });

  it('rejects fractional minor units', () => {
    expect(() => money(10.5, 'AED')).toThrow(RangeError);
  });

  it('adds and subtracts within one currency', () => {
    expect(add(money(100, 'AED'), money(250, 'AED'))).toEqual(money(350, 'AED'));
    expect(subtract(money(100, 'AED'), money(250, 'AED'))).toEqual(money(-150, 'AED'));
  });

  it('never mixes currencies', () => {
    expect(() => add(money(100, 'AED'), money(100, 'USD'))).toThrow(CurrencyMismatchError);
    expect(() => sum([money(1, 'INR'), money(1, 'AED')], 'INR')).toThrow(CurrencyMismatchError);
  });

  it('sums an empty list to zero in the given currency', () => {
    expect(sum([], 'USD')).toEqual(money(0, 'USD'));
    expect(isZero(sum([], 'USD'))).toBe(true);
  });

  it('negates', () => {
    expect(negate(money(500, 'INR'))).toEqual(money(-500, 'INR'));
  });

  describe('allocate', () => {
    it('splits a bill in two equal shares (AED 142.30 → 71.15 + 71.15)', () => {
      expect(allocate(money(14230, 'AED'), [1, 1]).map((m) => m.minor)).toEqual([7115, 7115]);
    });

    it('gives the remainder to the first shares (AED 100.00 / 3)', () => {
      expect(allocate(money(10000, 'AED'), [1, 1, 1]).map((m) => m.minor)).toEqual([3334, 3333, 3333]);
    });

    it('always adds back to the total (property)', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -10_000_000, max: 10_000_000 }),
          fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 8 }),
          (minor, ratios) => {
            const parts = allocate(money(minor, 'AED'), ratios);
            return parts.reduce((a, p) => a + p.minor, 0) === minor;
          },
        ),
      );
    });

    it('rejects empty or non-positive ratios', () => {
      expect(() => allocate(money(100, 'AED'), [])).toThrow(RangeError);
      expect(() => allocate(money(100, 'AED'), [1, 0])).toThrow(RangeError);
    });
  });

  describe('parseAmount', () => {
    it.each([
      ['95.00', 'AED', 9500],
      ['9,265.00', 'AED', 926500],
      ['1,50,000', 'INR', 15000000],
      ['24.99', 'USD', 2499],
      ['64.5', 'AED', 6450],
    ] as const)('parses %s %s', (text, ccy, minor) => {
      expect(parseAmount(text, ccy)).toEqual(money(minor, ccy));
    });

    it('throws on text that is not a number', () => {
      expect(() => parseAmount('abc', 'AED')).toThrow(SyntaxError);
    });
  });

  describe('formatMoney', () => {
    it('uses western grouping for AED and USD', () => {
      expect(formatMoney(money(5697950, 'AED'))).toBe('AED 56,979.50');
      expect(formatMoney(money(780640, 'USD'))).toBe('$7,806.40');
    });

    it('uses Indian grouping and no decimals for INR', () => {
      expect(formatMoney(money(237051200, 'INR'))).toBe('Rs 23,70,512');
    });

    it('puts the sign before the currency', () => {
      expect(formatMoney(money(-14230, 'AED'))).toBe('−AED 142.30');
      expect(formatMoney(money(-2499, 'USD'))).toBe('−$24.99');
      expect(formatMoney(money(8900, 'AED'), { signed: true })).toBe('+AED 89.00');
    });
  });
});
