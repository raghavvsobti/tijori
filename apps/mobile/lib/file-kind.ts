/** Works out what a stored file is, so it opens in the right app and shares with the right name and type.
 *  Android pickers often give a name without an extension. Without one the share sheet sends the file as a `.bin`. */

export interface FileKind {
  ext: string;
  mime: string;
}

const KINDS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.gif': 'image/gif',
};

const BY_MIME: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heic',
  'image/gif': '.gif',
};

/** The extension of a name or path, lower case with the dot, or '' when it has none we know. */
export function extOf(name: string): string {
  const m = /(\.[a-z0-9]{2,5})(?:[?#].*)?$/i.exec(name);
  const ext = m?.[1]?.toLowerCase() ?? '';
  return ext in KINDS ? ext : '';
}

/** What the first bytes of a file say it is. */
export function sniff(head: Uint8Array): FileKind | null {
  const at = (i: number) => head[i] ?? -1;
  const text = (from: number, s: string) => [...s].every((c, i) => at(from + i) === c.charCodeAt(0));
  if (text(0, '%PDF')) return kind('.pdf');
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return kind('.jpg');
  if (at(0) === 0x89 && text(1, 'PNG')) return kind('.png');
  if (text(0, 'RIFF') && text(8, 'WEBP')) return kind('.webp');
  if (text(0, 'GIF8')) return kind('.gif');
  if (text(4, 'ftyp') && (text(8, 'heic') || text(8, 'heix') || text(8, 'mif1') || text(8, 'heif'))) return kind('.heic');
  return null;
}

export function kind(ext: string): FileKind {
  const e = ext === '.jpeg' ? '.jpg' : ext;
  return { ext: e, mime: KINDS[e] ?? 'application/octet-stream' };
}

/** Best guess from everything we know: the bytes first, then the picker's type, then the name. */
export function kindOf(opts: { head?: Uint8Array | null; mime?: string | null; name?: string; uri?: string }): FileKind | null {
  const fromBytes = opts.head ? sniff(opts.head) : null;
  if (fromBytes) return fromBytes;
  const fromMime = opts.mime ? BY_MIME[opts.mime.toLowerCase()] : undefined;
  if (fromMime) return kind(fromMime);
  const fromName = extOf(opts.name ?? '') || extOf(opts.uri ?? '');
  return fromName ? kind(fromName) : null;
}

/** A name safe for a file another app receives, ending in the right extension. */
export function shareName(name: string, k: FileKind | null): string {
  const clean =
    name
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'document';
  if (!k) return clean;
  const base = extOf(clean) ? clean.slice(0, clean.length - extOf(clean).length) : clean;
  return `${base || 'document'}${k.ext}`;
}
