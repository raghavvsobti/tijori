import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { uuid } from './ids';
import { withoutLock } from './lock-hold';
import type { DocFile } from './docs';

/** Documents live in the app's own folder, so no other app sees them and they stay when the original is deleted. */
function folder(): Directory {
  const d = new Directory(Paths.document, 'docs');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

function keep(uri: string, name: string): DocFile {
  const ext = /\.[a-z0-9]{2,5}$/i.exec(name)?.[0] ?? '';
  const dest = new File(folder(), `${uuid()}${ext}`);
  new File(uri).copySync(dest);
  return { uri: dest.uri, name };
}

/** A PDF or image from the phone's files. Null if cancelled. */
export async function pickDocFile(): Promise<DocFile | null> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return null;
    const r = await File.pickFileAsync({ mimeTypes: ['application/pdf', 'image/*'] });
    if (r.canceled || !r.result) return null;
    return keep(r.result.uri, r.result.name ?? 'document');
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

/** Opens a document in another app (PDF viewer, gallery) or sends it, through the share sheet. */
export async function openDocFile(f: DocFile): Promise<void> {
  return withoutLock(async () => {
    if (Platform.OS === 'web') return;
    await Sharing.shareAsync(f.uri, { dialogTitle: f.name });
  });
}

export function removeDocFile(f: DocFile): void {
  try {
    const file = new File(f.uri);
    if (file.exists) file.delete();
  } catch {
    // already gone
  }
}
