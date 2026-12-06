import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { BrandMark } from '../components/ui';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { useTheme } from './theme';

export const APP_LOCK_KEY = 'appLock';

/** Away this long or more, and Tijori asks again. Short trips to the camera or a file picker don't count. */
export const LOCK_AFTER_MS = 60_000;

/** True when this phone has a fingerprint, face or screen lock Tijori can ask for. */
export async function canLock(): Promise<boolean> {
  if (Platform.OS === 'web' || isTestMode()) return false;
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

export async function unlock(): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Tijori', cancelLabel: 'Cancel', disableDeviceFallback: false });
  return r.success;
}

/** Covers the app with a lock screen on every open, until the fingerprint, face or phone PIN matches. */
export function AppLock({ children }: { children: ReactNode }) {
  const { p } = useTheme();
  const { settings, onboarded } = useAppState();
  const [enabled] = usePersisted<boolean>(settings, APP_LOCK_KEY, true);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  const [failed, setFailed] = useState(false);
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);
  const active = enabled && onboarded && supported === true;

  useEffect(() => {
    void canLock().then(setSupported);
  }, []);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setFailed(false);
    try {
      if (await unlock()) setLocked(false);
      else setFailed(true);
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt.current = Date.now();
      if (s === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current >= LOCK_AFTER_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const showing = active && locked;
  useEffect(() => {
    if (showing && AppState.currentState === 'active') void ask();
  }, [showing, ask]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {showing || (enabled && onboarded && supported === null) ? (
        <View testID="lock.screen" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
          <BrandMark size={84} />
          <Text style={{ fontSize: 24, fontWeight: '700', color: p.text }}>Tijori is locked</Text>
          <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center' }}>{failed ? 'That did not match. Try again.' : 'Use your fingerprint, face or phone PIN.'}</Text>
          {supported ? (
            <Pressable testID="lock.unlock" onPress={() => void ask()} style={{ marginTop: 8, height: 50, paddingHorizontal: 36, borderRadius: 25, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: '#fff' }}>Unlock</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
