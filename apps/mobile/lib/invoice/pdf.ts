import { pdfSafe, textWidth } from './helvetica';
import { PAGE, type Op } from './layout';

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(' ');
};
const esc = (s: string): string => pdfSafe(s).replace(/([\\()])/g, '\\$1');
const num = (n: number): string => Number(n.toFixed(2)).toString();

/**
 * Writes pages of drawing instructions as a PDF file. Plain PDF 1.4 with the two Helvetica fonts every reader
 * carries, so there is nothing to embed and the file is a few kilobytes. Returns the file's bytes.
 */
export function writePdf(pages: readonly (readonly Op[])[], info: { title: string; author: string }): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => objects.push(body);
  const catalog = add('');
  const tree = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const ops of pages) {
    const out: string[] = [];
    for (const o of ops) {
      if (o.t === 'rect') out.push(`${rgb(o.color)} rg ${num(o.x)} ${num(PAGE.h - o.y - o.h)} ${num(o.w)} ${num(o.h)} re f`);
      else if (o.t === 'line') out.push(`${rgb(o.color)} RG ${num(o.w)} w ${num(o.x1)} ${num(PAGE.h - o.y1)} m ${num(o.x2)} ${num(PAGE.h - o.y2)} l S`);
      else {
        // right-aligned text ends at x: step back by its own width
        const x = o.align === 'r' ? o.x - textWidth(o.text, o.size, !!o.bold) : o.x;
        out.push(`BT /${o.bold ? 'F2' : 'F1'} ${num(o.size)} Tf ${rgb(o.color ?? '#000000')} rg ${num(x)} ${num(PAGE.h - o.y)} Td (${esc(o.text)}) Tj ET`);
      }
    }
    const stream = out.join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const meta = add(`<< /Title (${esc(info.title)}) /Author (${esc(info.author)}) /Producer (Tijori) >>`);

  // every character written is plain ASCII, so a character is a byte and offsets can be counted on the string
  let file = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${meta} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i) & 0xff;
  return bytes;
}
