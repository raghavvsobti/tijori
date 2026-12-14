// Widths of Helvetica and Helvetica-Bold in thousandths of the font size, for the printable ASCII characters 32 to 126.
// These are Adobe's standard metrics for the fonts every PDF reader has built in. The PDF writer needs them to
// right-align amounts and wrap long lines.
export const HELV: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334,
  584,
];
export const HELV_BOLD: readonly number[] = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389,
  584,
];

/** Text the built-in PDF fonts can draw: plain ASCII. Common symbols are spelled out, the rest become "?". */
export function pdfSafe(text: string): string {
  return text
    .replace(/₹/g, 'Rs. ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[  ]/g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E]/g, '?');
}

/** How wide a line of text is, in points. */
export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? HELV_BOLD : HELV;
  let w = 0;
  for (const ch of pdfSafe(text)) w += table[ch.charCodeAt(0) - 32] ?? 556;
  return (w * size) / 1000;
}

/** Breaks text into lines no wider than `max` points. A single word longer than the line is cut. */
export function wrapText(text: string, size: number, max: number, bold = false): string[] {
  const out: string[] = [];
  // split into paragraphs first: a line break is not a character the font can draw
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of pdfSafe(para).split(/\s+/).filter(Boolean)) {
      while (textWidth(word, size, bold) > max) {
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > max - textWidth(line ? `${line} ` : '', size, bold)) cut--;
        if (line && textWidth(`${line} ${word.slice(0, cut)}`, size, bold) > max) {
          out.push(line);
          line = '';
          continue;
        }
        out.push(line ? `${line} ${word.slice(0, cut)}` : word.slice(0, cut));
        line = '';
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, bold) > max && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}
