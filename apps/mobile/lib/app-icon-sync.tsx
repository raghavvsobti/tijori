import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useAppState } from './app-state';
import { APP_ICON_KEY, DEFAULT_APP_ICON, appIcon, setCurrentAppIcon } from './app-icon';
import { usePersisted } from './persisted';
import { setAppIcon } from '../modules/sms-reader';

/**
 * Keeps Tijori's mark and the launcher icon on the saved theme. The mark changes at once. The
 * launcher icon changes when the app goes to the background: some launchers close an app whose
 * icon changes, and nobody should lose the screen they are on.
 */
export function AppIconSync() {
  const { settings } = useAppState();
  const [saved] = usePersisted<string>(settings, APP_ICON_KEY, DEFAULT_APP_ICON);
  const id = appIcon(saved);
  const want = useRef(id);
  want.current = id;

  useEffect(() => setCurrentAppIcon(id), [id]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') setAppIcon(want.current);
    });
    return () => sub.remove();
  }, []);

  return null;
}
