import { PLAY_BUILD } from '../lib/distribution';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { findUpdate, installRelease, restartIntoUpdate, type Found } from '../lib/app-update';
import { useTheme } from '../lib/theme';
import { Text } from './text';

const EVERY_MS = 30 * 60 * 1000;

/** Looks for a new version now and then, and shows one "Update" button when there is one. Android only. */
export function UpdateBanner() {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const [found, setFound] = useState<Found>({ kind: 'none' });
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const last = useRef(0);

  const look = useCallback(async () => {
    if (Date.now() - last.current < EVERY_MS) return;
    last.current = Date.now();
    try {
      const f = await findUpdate();
      if (f.kind !== 'none') setFound(f);
    } catch {
      // No internet or GitHub said no: try again later.
      last.current = 0;
    }
  }, []);

  useEffect(() => {
    if (PLAY_BUILD || Platform.OS !== 'android') return;
    const first = setTimeout(() => void look(), 4000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void look());
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [look]);

  if (found.kind === 'none' || hidden) return null;

  const update = async () => {
    setNote('');
    if (found.kind === 'ota') {
      setBusy(1);
      await restartIntoUpdate().catch(() => setNote('Could not restart. Close Tijori and open it again.'));
      setBusy(null);
      return;
    }
    setBusy(0);
    try {
      const r = await installRelease(found.release, setBusy);
      if (r === 'allow') setNote('Allow Tijori to install apps, then come back and tap Update again.');
      if (r === 'browser') setNote('The download opened in your browser. Tap the file when it finishes.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'The update did not work. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const title = found.kind === 'apk' ? `New app version (${found.release.build})` : 'New version ready';
  const sub =
    note ||
    (busy !== null && found.kind === 'apk'
      ? `Downloading… ${Math.round(busy * 100)}%`
      : found.kind === 'apk'
        ? `Download ${Math.max(1, Math.round(found.release.sizeBytes / 1e6))} MB and install. Your data stays.`
        : 'Tap Update. Tijori restarts in a second.');

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, top: insets.top + 6 }}>
      <View
        testID="update.banner"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, boxShadow: '0 10px 30px -12px rgba(0,0,0,0.45)' }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>{title}</Text>
          <Text style={{ fontSize: 13, lineHeight: 18, color: note ? p.neg : p.sub }}>{sub}</Text>
        </View>
        {busy === null ? (
          <Pressable testID="update.later" onPress={() => setHidden(true)} hitSlop={8} style={{ paddingHorizontal: 6, paddingVertical: 8 }}>
            <Text style={{ fontSize: 14, color: p.sub }}>Later</Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="update.go"
          onPress={() => void update()}
          disabled={busy !== null}
          accessibilityRole="button"
          style={{ paddingHorizontal: 16, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: p.accent, opacity: busy !== null ? 0.6 : 1 }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.onAccent }}>{busy !== null ? 'Wait…' : 'Update'}</Text>
        </Pressable>
      </View>
    </View>
  );
}
