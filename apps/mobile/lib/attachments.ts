import { withoutLock } from './lock-hold';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { uuid } from './ids';
import type { Attachment } from './assets';

/** Photos and documents live in the app's own folder, so they stay even if the original is deleted. */
function folder(): Directory {
  const d = new Directory(Paths.document, 'attachments');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

function keep(uri: string, name: string): Attachment {
  const ext = /\.[a-z0-9]{2,5}$/i.exec(name)?.[0] ?? '';
  const dest = new File(folder(), `${uuid()}${ext}`);
  new File(uri).copySync(dest);
  return { uri: dest.uri, name };
}

export async function pickPhotos(): Promise<Attachment[]> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return [];
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.7 });
    if (r.canceled) return [];
    return r.assets.map((a, i) => keep(a.uri, a.fileName ?? `photo-${i + 1}.jpg`));
  });
}

export async function pickDocument(): Promise<Attachment | null> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return null;
    const picked = await File.pickFileAsync();
    const f = Array.isArray(picked) ? picked[0] : picked;
    if (!f || (f as { canceled?: boolean }).canceled) return null;
    const file = (f as { result?: File }).result ?? (f as File);
    return keep(file.uri, file.name ?? 'document');
  });
}

/** Opens a photo or document in another app (PDF viewer, gallery) through the share sheet. */
export async function openAttachment(a: Attachment): Promise<void> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return;
    await Sharing.shareAsync(a.uri, { dialogTitle: a.name });
  });
}

export function removeAttachment(a: Attachment): void {
  try {
    const f = new File(a.uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

/** One bill photo, from the camera or the gallery, copied into Tijori's folder. Null if cancelled. */
export async function takeBillPhoto(from: 'camera' | 'gallery'): Promise<Attachment | null> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return null;
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) throw new Error('Camera access is off. Turn it on for Tijori in Android settings.');
    }
    const opts = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.8 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled || !r.assets[0]) return null;
    return keep(r.assets[0].uri, r.assets[0].fileName ?? 'bill.jpg');
  });
}

/** Bill photos by entry id. */
export const RECEIPTS_KEY = 'receipts';
export type Receipts = Record<string, Attachment>;
