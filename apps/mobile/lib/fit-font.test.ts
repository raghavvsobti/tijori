import { describe, expect, it } from 'vitest';
import { fitFont } from './fit-font';

describe('fitFont', () => {
  it('keeps the size when the text fits, shrinks in step when it is longer, and stops at the floor', () => {
    expect(fitFont('AED 95.00', 18, 9)).toBe(18);
    expect(fitFont('AED 2,402.50', 18, 9)).toBe(13.5);
    expect(fitFont('₹12,34,56,789.00 and more', 18, 9)).toBe(10);
    expect(fitFont('x'.repeat(40), 18, 9, 12)).toBe(12);
  });
});
