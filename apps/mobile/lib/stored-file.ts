import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { kindOf, shareName, type FileKind } from './file-kind';
import { uuid } from './ids';
import { withoutLock } from './lock-hold';

/** A file Tijori keeps in its own folder, with the name the person sees. */
export interface StoredFile {
  uri: string;
  name: string;
}

function head(uri: string): Uint8Array | null {
  try {
    const h = new File(uri).open();
    try {
      return h.readBytesSync(16);
    } finally {
      h.close();
    }
  } catch {
    return null;
  }
}

/** What a stored file is. Reads its first bytes, so files saved before this fix (with no extension) work too. */
export function storedKind(f: StoredFile): FileKind | null {
  return kindOf({ head: head(f.uri), name: f.name, uri: f.uri });
}

/** Copies a picked file into `dir` with an extension that matches what it is, and a display name that ends in it. */
export function keepFile(dir: string, uri: string, name: string, mime?: string | null): StoredFile {
  const d = new Directory(Paths.document, dir);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  const tmp = new File(d, uuid());
  new File(uri).copySync(tmp);
  const k = kindOf({ head: head(tmp.uri), mime: mime ?? null, name, uri });
  if (!k) return { uri: tmp.uri, name: shareName(name, null) };
  const dest = new File(d, `${uuid()}${k.ext}`);
  tmp.moveSync(dest);
  return { uri: dest.uri, name: shareName(name, k) };
}

/** Sends a file through the share sheet under its real name and type, so the other app gets "Passport.pdf", not a .bin. */
export async function shareStored(f: StoredFile): Promise<void> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return;
    const k = storedKind(f);
    const dir = new Directory(Paths.cache, 'share');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const out = new File(dir, shareName(f.name, k));
    if (out.exists) out.delete();
    new File(f.uri).copySync(out);
    await Sharing.shareAsync(out.uri, { dialogTitle: f.name, ...(k ? { mimeType: k.mime } : {}) });
  });
}

/** Opens a file in a viewer app (PDF reader, gallery). Falls back to the share sheet when no app can view it. */
export async function openStored(f: StoredFile): Promise<void> {
  if (Platform.OS === 'web') return;
  const k = storedKind(f);
  try {
    await withoutLock(() => new File(f.uri).preview({ title: f.name, ...(k ? { mimeType: k.mime } : {}) }));
  } catch {
    await shareStored(f);
  }
}
