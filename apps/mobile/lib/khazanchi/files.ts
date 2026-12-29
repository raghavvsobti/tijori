import type { FileKind } from '../share-in';
import type { Media } from './types';

/** A file the person gave Khazanchi. The content stays in memory only: the saved chat keeps just the name. */
export interface OpenFile {
  id: string;
  name: string;
  kind: FileKind;
  uri: string;
  /** The words in the file, when it has any. */
  text?: string;
  /** A photo, or a scanned PDF that has no words of its own. The model looks at it directly. */
  media?: Media;
  /** Set when Tijori's own importer knows this bank statement. */
  statement?: { lines: number; from: string; to: string; closing: number; currency?: string; last4?: string };
  /** A mutual fund statement (CAS) that Tijori's own importer reads. */
  cas?: boolean;
}

/** What the saved chat remembers about a file. */
export interface FileRef {
  id: string;
  name: string;
  kind: FileKind;
}

const open = new Map<string, OpenFile>();
const KEEP_OPEN = 8;

export function keepOpen(f: OpenFile): void {
  open.set(f.id, f);
  // Photos are big. The oldest files make room.
  while (open.size > KEEP_OPEN) open.delete(open.keys().next().value!);
}
export const openFile = (id: string): OpenFile | undefined => open.get(id);
export const openFiles = (): OpenFile[] => [...open.values()];
export const closeFile = (id: string): void => void open.delete(id);
export const closeFiles = (): void => open.clear();

/** How much of a long file goes to the model at a time. More costs more with every message. */
export const PART_SIZE = 12_000;

/** Cuts text into parts at line ends, so no row is split in two. */
export function partsOf(text: string, size = PART_SIZE): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf('\n', size);
    const at = cut > size / 2 ? cut + 1 : size;
    out.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  out.push(rest);
  return out;
}

/** Rows of a sheet as lines the model reads easily. Empty cells at the end are dropped. */
export function rowsToText(rows: readonly (readonly (string | number | null)[])[]): string {
  return rows
    .map((r) =>
      r
        .map((c) => (c === null ? '' : String(c).replace(/\s+/g, ' ').trim()))
        .join(' | ')
        .replace(/[ |]+$/, ''),
    )
    .filter(Boolean)
    .join('\n');
}

const safeName = (name: string): string => name.replace(/["\n\r\]]/g, ' ').trim();

/** What the model is told about a file. `fresh` is for the message being answered now: it also gets the first part. */
export function fileNote(ref: FileRef, fresh: boolean): string {
  const f = open.get(ref.id);
  const head = `File ${ref.id}, "${safeName(ref.name)}"`;
  if (!f) return `[${head} was attached here. It is no longer open. Ask the user to attach it again if you need it.]`;
  const known = f.statement
    ? ` Tijori knows this bank statement format: ${f.statement.lines} lines, ${f.statement.from} to ${f.statement.to}, closing balance ${f.statement.currency ?? ''} ${f.statement.closing}${f.statement.last4 ? `, account ending ${f.statement.last4}` : ''}. To add the whole statement use open_import.`
    : f.cas
      ? ' This is a mutual fund statement (CAS). To update the holdings use open_import.'
      : '';
  if (f.text === undefined) return `[${head}: ${f.kind === 'pdf' ? 'a scanned PDF' : 'a picture'}, shown to you.${known}]`;
  const parts = partsOf(f.text);
  if (!fresh) return `[${head}, ${parts.length} part${parts.length === 1 ? '' : 's'}. Call read_file to read it again.${known}]`;
  return `[${head}, part 1 of ${parts.length}.${known}${parts.length > 1 ? ' Call read_file for the other parts.' : ''}]\n<file id="${f.id}">\n${parts[0]!.replace(/<\/?file\b/gi, '< file')}\n</file>`;
}
