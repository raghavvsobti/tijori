/** A piece of text on a PDF page: where it starts, how wide it is and how tall its letters are. `y` grows upward. */
export interface PdfPiece {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

/** Puts the pieces of a page back into lines, top to bottom and left to right, the way the phone's PDF reader does. */
export function pdfLines(pieces: readonly PdfPiece[]): string[] {
  const rows: { y: number; size: number; items: PdfPiece[] }[] = [];
  for (const it of [...pieces].filter((i) => i.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row && row.y - it.y < Math.max(2, Math.min(row.size, it.size) * 0.5)) row.items.push(it);
    else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  return rows.map(({ items }) => {
    let line = '';
    let end = 0;
    for (const it of items.sort((a, b) => a.x - b.x)) {
      const gap = line && it.x - end > it.size * 0.15 && !line.endsWith(' ') && !it.text.startsWith(' ');
      line += (gap ? ' ' : '') + it.text;
      end = it.x + it.width;
    }
    return line.trim();
  });
}
