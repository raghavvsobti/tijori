import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { parseBankStatement } from '../bank-import';
import { toBase64 } from '../cloud/bytes';
import { newId } from '../ids';
import { withoutLock } from '../lock-hold';
import { pickFile, readBytes } from '../pick-file';
import { fileKindOf, guessChoice, recallPdfText, rememberPdfText } from '../share-in';
import { readXls } from '../xls';
import { readXlsx } from '../xlsx-read';
import { readImageText, readPdfText } from '../../modules/sms-reader';
import { rowsToText, type OpenFile } from './files';
import { shrinkPhoto } from './shrink';

export interface Picked {
  uri: string;
  name: string;
  mime: string;
}

export type PickFrom = 'photos' | 'camera' | 'files';

/** Asks for photos or a file. An empty list when the person changed their mind. */
export async function pick(from: PickFrom, max: number): Promise<Picked[]> {
  if (from === 'files' || Platform.OS === 'web') {
    const f = await pickFile(from === 'files' ? ['*/*'] : ['image/*']);
    return f ? [{ uri: f.uri, name: f.name, mime: f.mime }] : [];
  }
  return withoutLock(async () => {
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) throw new Error('Camera access is off. Turn it on for Tijori in Android settings.');
    }
    const opts = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.9 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: max > 1, selectionLimit: max });
    return r.canceled ? [] : r.assets.slice(0, max).map((a, i) => ({ uri: a.uri, name: a.fileName ?? `Photo ${i + 1}.jpg`, mime: a.mimeType ?? 'image/jpeg' }));
  });
}

/** The PDF needs its password before anything in it can be read. */
export class LockedFile extends Error {}

const MAX_FILE = 25_000_000;
/** A scan goes to the provider whole, so it has to stay small. */
const MAX_SCAN = 6_000_000;

/** Reads a file on this device: words from PDF, Excel and CSV files, a smaller copy of a photo. */
export async function openPicked(f: Picked, password = ''): Promise<OpenFile> {
  const bytes = await readBytes(f.uri);
  if (!bytes.length) throw new Error('This file is empty.');
  if (bytes.length > MAX_FILE) throw new Error('This file is over 25 MB. Pick a smaller one.');
  const kind = fileKindOf(f.name, f.mime, bytes.subarray(0, 8));
  const file: OpenFile = { id: newId('f'), name: f.name, kind, uri: f.uri };

  if (kind === 'image') {
    const media = await shrinkPhoto(bytes, f.mime);
    if (media) return { ...file, media };
    // The picture did not open. The words in it still help.
    const words = await readImageText(f.uri).catch(() => '');
    if (!words.trim()) throw new Error('Could not open this photo. Take a screenshot of it and attach that.');
    return { ...file, text: words };
  }

  if (kind === 'pdf') {
    let text = password ? undefined : recallPdfText(f.uri);
    if (text === undefined) {
      try {
        text = await readPdfText(f.uri, password);
      } catch (e) {
        if ((e as { code?: string })?.code === 'BAD_PASSWORD' || /password/i.test(String(e))) throw new LockedFile(password ? 'Wrong password. Try again.' : 'This PDF has a password.');
        throw e;
      }
      rememberPdfText(f.uri, text);
    }
    if (text.replace(/\s/g, '').length < 40) {
      if (password) throw new Error('This PDF is a scan with a password. Take screenshots of its pages and attach those.');
      if (bytes.length > MAX_SCAN) throw new Error('This PDF is a scan and too big to send. Take screenshots of the pages you need.');
      return { ...file, media: { mime: 'application/pdf', data: toBase64(bytes) } };
    }
    return { ...file, text, ...known(() => parseBankStatement({ text: text! })), ...(guessChoice('pdf', text) === 'cas' ? { cas: true } : {}) };
  }

  if (kind === 'xls') {
    const rows = readXls(bytes);
    return { ...file, text: rowsToText(rows), ...known(() => parseBankStatement({ rows })) };
  }
  if (kind === 'xlsx') {
    const sheets = readXlsx(bytes).filter((s) => s.rows.length);
    const text = sheets.map((s) => (sheets.length > 1 ? `Sheet: ${s.name}\n` : '') + rowsToText(s.rows)).join('\n\n');
    if (!text) throw new Error('This Excel file has no rows.');
    return { ...file, text };
  }
  if (kind === 'csv' || /\.txt$/i.test(f.name) || f.mime.startsWith('text/')) {
    const text = new TextDecoder('utf-8').decode(bytes);
    return { ...file, text, ...known(() => parseBankStatement({ text })) };
  }
  throw new Error('Khazanchi reads photos, PDF, Excel and CSV files. This is something else.');
}

/** Details of a bank statement that Tijori's own importer reads, or nothing when it does not. */
function known(parse: () => ReturnType<typeof parseBankStatement>): Pick<OpenFile, 'statement'> {
  try {
    const st = parse();
    const first = st.rows[0];
    const last = st.rows[st.rows.length - 1];
    if (!first || !last) return {};
    return { statement: { lines: st.rows.length, from: first.date, to: last.date, closing: st.closingMinor / 100, ...(st.currency ? { currency: st.currency } : {}), ...(st.account ? { last4: st.account } : {}) } };
  } catch {
    return {};
  }
}
