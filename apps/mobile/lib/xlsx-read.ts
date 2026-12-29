import { text as decode } from './cloud/bytes';
import { openZip } from './unzip';

export type XlsxCell = string | number | null;
export interface XlsxSheet {
  name: string;
  rows: XlsxCell[][];
}

const plain = (s: string): string =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** All the words inside one cell or shared string. Phonetic hints for Japanese are left out. */
const words = (xml: string): string => plain([...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => m[1] ?? '').join(''));

const columnOf = (ref: string): number => {
  let n = 0;
  for (const c of ref.replace(/[^A-Z]/g, '')) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
};

/** An Excel day number as YYYY-MM-DD. */
const dayOf = (serial: number): string => new Date(Math.round((serial - 25569) * 86_400_000)).toISOString().slice(0, 10);
const BUILT_IN_DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 57]);

/** Which cell styles show a date. Excel keeps dates as plain numbers, so only the style tells. */
function dateStyles(xml: string): Set<number> {
  const custom = new Set<number>();
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const code = plain(attr(m[0], 'formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (/[dy]/i.test(code)) custom.add(Number(attr(m[0], 'numFmtId')));
  }
  const out = new Set<number>();
  const xfs = /<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(xml)?.[0] ?? '';
  [...xfs.matchAll(/<xf\b[^>]*>/g)].forEach((m, i) => {
    const id = Number(attr(m[0], 'numFmtId') ?? 0);
    if (BUILT_IN_DATES.has(id) || custom.has(id)) out.add(i);
  });
  return out;
}

/** Every sheet of an .xlsx file as rows of text and numbers. */
export function readXlsx(file: Uint8Array): XlsxSheet[] {
  const zip = openZip(file);
  const part = (name: string): string => {
    const b = zip.read(name);
    return b ? decode(b) : '';
  };
  const book = part('xl/workbook.xml');
  if (!book) throw new Error('This is not an Excel .xlsx file');
  const shared = [...part('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => words(m[1] ?? ''));
  const dates = dateStyles(part('xl/styles.xml'));
  const targets = new Map([...part('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], 'Id') ?? '', attr(m[0], 'Target') ?? '']));
  return [...book.matchAll(/<sheet\b[^>]*>/g)].map((m, i) => {
    const target = targets.get(attr(m[0], 'r:id') ?? '') ?? `worksheets/sheet${i + 1}.xml`;
    const xml = part(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows: XlsxCell[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row: XlsxCell[] = [];
      for (const c of (r[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = ` ${c[1] ?? ''}`;
        const inner = c[2] ?? '';
        const at = attr(tag, 'r') ? columnOf(attr(tag, 'r')!) : row.length;
        const type = attr(tag, 't');
        const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let value: XlsxCell = null;
        if (type === 'inlineStr') value = words(inner);
        else if (raw === undefined) value = null;
        else if (type === 's') value = shared[Number(raw)] ?? '';
        else if (type === 'str' || type === 'e' || type === 'd') value = plain(raw);
        else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
        else value = dates.has(Number(attr(tag, 's') ?? 0)) && Number(raw) >= 1 ? dayOf(Number(raw)) : Number(raw);
        while (row.length < at) row.push(null);
        row[at] = value;
      }
      if (row.some((v) => v !== null && v !== '')) rows.push(row);
    }
    return { name: plain(attr(m[0], 'name') ?? `Sheet ${i + 1}`), rows };
  });
}
