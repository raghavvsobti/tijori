/** A small reader for the markdown that chat models write: headings, lists, tables, bold and code. */
export type Span = { text: string; bold?: boolean; code?: boolean };
export type Block = { type: 'p'; spans: Span[] } | { type: 'h'; spans: Span[] } | { type: 'li'; mark: string; spans: Span[] } | { type: 'table'; head: string[]; rows: string[][] } | { type: 'rule' };

/** Splits one line into plain, **bold** and `code` runs. Marks left open while a reply is still arriving stay as plain text. */
export function spans(line: string): Span[] {
  const out: Span[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let at = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > at) out.push({ text: line.slice(at, m.index) });
    out.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2]!, code: true });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ text: line.slice(at) });
  // A lone pair of stars at the end of a half-arrived line would flash on screen.
  return out.map((s) => (s.bold || s.code ? s : { text: s.text.replace(/\*\*/g, '').replace(/(^|\s)[*_](\S[^*_]*\S|\S)[*_](?=\s|[.,!?]|$)/g, '$1$2') })).filter((s) => s.text);
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim().replace(/\*\*/g, ''));
const isDivider = (line: string): boolean => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const isRow = (line: string): boolean => line.trim().startsWith('|') && line.trim().length > 1;

export function blocks(text: string): Block[] {
  const out: Block[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    if (isRow(line) && lines[i + 1] !== undefined && isDivider(lines[i + 1]!)) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isRow(lines[i]!)) rows.push(cells(lines[i++]!));
      i--;
      out.push({ type: 'table', head, rows });
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push({ type: 'rule' });
      continue;
    }
    const h = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      out.push({ type: 'h', spans: spans(h[1]!) });
      continue;
    }
    const li = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      out.push({ type: 'li', mark: li[2] ? `${li[2]}.` : '•', spans: spans(li[3]!) });
      continue;
    }
    const last = out[out.length - 1];
    // Lines with no blank line between them are one paragraph.
    if (last?.type === 'p' && lines[i - 1]?.trim()) last.spans.push({ text: '\n' }, ...spans(line.trim()));
    else out.push({ type: 'p', spans: spans(line.trim()) });
  }
  return out;
}
