import { describe, expect, it } from 'vitest';
import { pdfLines } from './pdf-lines';

const at = (text: string, x: number, y: number, width = text.length * 5) => ({ text, x, y, width, size: 10 });

describe('pdfLines', () => {
  it('rebuilds lines from pieces in any order', () => {
    expect(pdfLines([at('150.00', 200, 700), at('02-11-2026', 10, 701), at('CARREFOUR', 80, 700), at('Opening', 10, 720), at(' ', 60, 700)])).toEqual(['Opening', '02-11-2026 CARREFOUR 150.00']);
  });
  it('does not split a word that the PDF drew in two parts', () => {
    expect(pdfLines([at('CARRE', 10, 700, 25), at('FOUR', 35.2, 700, 20)])).toEqual(['CARREFOUR']);
  });
});
