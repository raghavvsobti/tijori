import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { withoutLock } from './lock-hold';

export interface PickedFile {
  uri: string;
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** Asks for one file. Works on the phone and in a browser. Null when the person changed their mind. */
export async function pickFile(mimeTypes: string[] = ['*/*']): Promise<PickedFile | null> {
  if (Platform.OS === 'web') {
    const f = await new Promise<globalThis.File | null>((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      if (!mimeTypes.includes('*/*')) input.accept = mimeTypes.join(',');
      input.onchange = () => done(input.files?.[0] ?? null);
      input.addEventListener('cancel', () => done(null));
      input.click();
    });
    return f ? { uri: URL.createObjectURL(f), name: f.name, mime: f.type, bytes: new Uint8Array(await f.arrayBuffer()) } : null;
  }
  const r = await withoutLock(() => File.pickFileAsync({ mimeTypes }));
  return r.canceled || !r.result ? null : { uri: r.result.uri, name: r.result.name || 'file', mime: r.result.type ?? '', bytes: new Uint8Array(await r.result.arrayBuffer()) };
}

/** The bytes behind an address that a picker or a share gave. */
export async function readBytes(uri: string): Promise<Uint8Array> {
  return new Uint8Array(await (Platform.OS === 'web' ? (await fetch(uri)).arrayBuffer() : new File(uri).arrayBuffer()));
}
