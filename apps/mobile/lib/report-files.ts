import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { withoutLock } from './lock-hold';

export type Ext = 'html' | 'txt' | 'csv';
export const MIME: Record<Ext | 'pdf', string> = { html: 'text/html', txt: 'text/plain', csv: 'text/csv', pdf: 'application/pdf' };

/** The browser build has no folder to write to, so it keeps files in memory for the session. */
const memory = new Map<string, string>();

function dir(): Directory {
  const d = new Directory(Paths.document, 'reports');
  if (!d.exists) d.create();
  return d;
}

export function saveFile(id: string, ext: Ext, text: string): void {
  if (Platform.OS === 'web') return void memory.set(`${id}.${ext}`, text);
  const f = new File(dir(), `${id}.${ext}`);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
}

export async function readFile(id: string, ext: Ext): Promise<string | null> {
  if (Platform.OS === 'web') return memory.get(`${id}.${ext}`) ?? null;
  try {
    const f = new File(dir(), `${id}.${ext}`);
    return f.exists ? await f.text() : null;
  } catch {
    return null;
  }
}

export function removeFiles(id: string): void {
  if (Platform.OS === 'web') {
    for (const e of ['html', 'txt', 'csv']) memory.delete(`${id}.${e}`);
    return;
  }
  for (const e of ['html', 'txt', 'csv']) {
    try {
      const f = new File(dir(), `${id}.${e}`);
      if (f.exists) f.delete();
    } catch {
      /* nothing to remove */
    }
  }
}

/** A name safe for the share sheet: letters, digits, spaces and . _ - only. */
export const niceName = (label: string, ext: string): string =>
  `${
    label
      .replace(/[^\p{L}\p{N} ._-]/gu, '')
      .trim()
      .replace(/\s+/g, ' ') || 'Tijori report'
  }.${ext}`;

export async function shareText(name: string, text: string, mime: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await withoutLock(() => Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: name }));
}

/** Saves bytes as a file and opens the share sheet. On the web it downloads the file. */
export async function shareBytes(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(bytes);
  await withoutLock(() => Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: name, UTI: 'org.openxmlformats.spreadsheetml.sheet' }));
}

/** Prints the HTML to a PDF file and opens the share sheet for it. */
export async function sharePdf(name: string, html: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const { uri } = await Print.printToFileAsync({ html });
  const out = new File(Paths.cache, name);
  if (out.exists) out.delete();
  new File(uri).copy(out);
  await withoutLock(() => Sharing.shareAsync(out.uri, { mimeType: MIME.pdf, dialogTitle: name }));
}
