import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { onSharedFile, takeSharedFile } from '../modules/sms-reader';

/** Opens "What is this?" when a file is shared to Tijori, at start or while the app is open. */
export function SharedFileWatch(): null {
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    const check = () => {
      void takeSharedFile()
        .then((f) => {
          if (alive && f) router.push({ pathname: '/share-in', params: { file: f.uri, name: f.name, mime: f.mime } });
        })
        .catch((e: unknown) => {
          if (alive) router.push({ pathname: '/share-in', params: { error: e instanceof Error ? e.message : String(e) } });
        });
    };
    // Let the first screen mount before pushing on top of it.
    const first = setTimeout(check, 400);
    const sub = onSharedFile(check);
    const state = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      alive = false;
      clearTimeout(first);
      sub?.remove();
      state.remove();
    };
  }, [router]);
  return null;
}
