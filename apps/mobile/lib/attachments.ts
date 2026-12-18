import { withoutLock } from './lock-hold';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { keepFile, openStored, shareStored } from './stored-file';
import type { Attachment } from './assets';

/** Photos and documents live in the app's own folder, so they stay even if the original is deleted. */
const keep = (uri: string, name: string, mime?: string | null): Attachment => keepFile('attachments', uri, name, mime);

/** Keeps a shared bill file (photo or PDF) in the app's own folder. */
export const keepBill = (uri: string, name: string, mime?: string | null): Attachment => keep(uri, name, mime);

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
    return keep(file.uri, file.name || 'document', file.type);
  });
}

/** Opens a photo or document in a viewer app. */
export const openAttachment = (a: Attachment): Promise<void> => openStored(a);

/** Sends a photo or document through the share sheet under its real name and type. */
export const shareAttachment = (a: Attachment): Promise<void> => shareStored(a);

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
