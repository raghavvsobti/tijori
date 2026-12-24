import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { withoutLock } from './lock-hold';

/** Asks for one file. Works on the phone and in a browser. Null when the person changed their mind. */
export async function pickFile(mimeTypes: string[] = ['*/*']): Promise<{ uri: string; bytes: Uint8Array } | null> {
  if (Platform.OS === 'web') {
    const f = await new Promise<Blob | null>((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = () => done(input.files?.[0] ?? null);
      input.addEventListener('cancel', () => done(null));
      input.click();
    });
    return f ? { uri: URL.createObjectURL(f), bytes: new Uint8Array(await f.arrayBuffer()) } : null;
  }
  const r = await withoutLock(() => File.pickFileAsync({ mimeTypes }));
  return r.canceled || !r.result ? null : { uri: r.result.uri, bytes: new Uint8Array(await r.result.arrayBuffer()) };
}
