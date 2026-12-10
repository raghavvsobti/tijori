import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { withoutLock } from './lock-hold';
import { keepFile, openStored, shareStored } from './stored-file';
import type { DocFile } from './docs';

/** Documents live in the app's own folder, so no other app sees them and they stay when the original is deleted. */
const keep = (uri: string, name: string, mime?: string | null): DocFile => keepFile('docs', uri, name, mime);

/** A PDF or image from the phone's files. Null if cancelled. */
export async function pickDocFile(): Promise<DocFile | null> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return null;
    const r = await File.pickFileAsync({ mimeTypes: ['application/pdf', 'image/*'] });
    if (r.canceled || !r.result) return null;
    return keep(r.result.uri, r.result.name || 'document', r.result.type);
  });
}

/** Photos from the gallery or the camera. */
export async function pickDocPhotos(from: 'camera' | 'gallery'): Promise<DocFile[]> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return [];
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) throw new Error('Camera access is off. Turn it on for Tijori in Android settings.');
    }
    const opts = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.9 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: true });
    if (r.canceled) return [];
    return r.assets.map((a, i) => keep(a.uri, a.fileName ?? `photo-${i + 1}.jpg`));
  });
}

/** Opens a document in a viewer app (PDF reader, gallery). */
export const openDocFile = (f: DocFile): Promise<void> => openStored(f);

/** Sends a document through the share sheet under its real name and type. */
export const shareDocFile = (f: DocFile): Promise<void> => shareStored(f);

export function removeDocFile(f: DocFile): void {
  try {
    const file = new File(f.uri);
    if (file.exists) file.delete();
  } catch {
    // already gone
  }
}
