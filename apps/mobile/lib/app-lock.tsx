import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import { Text } from '../components/text';
import * as LocalAuthentication from 'expo-local-authentication';
import { BrandMark, Icon } from '../components/ui';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { useTheme } from './theme';
import { onHold } from './lock-hold';

export { withoutLock } from './lock-hold';

export const APP_LOCK_KEY = 'appLock';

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
      // the PIN screen hands back 'active' a moment after it closes
      setTimeout(() => {
        asking.current = false;
      }, 1000);
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // The phone PIN screen and the camera also send Tijori to the background: don't lock for those.
      if (s === 'background' && !asking.current && !onHold()) setLocked(true);
      // Coming back to a locked app asks for the fingerprint straight away, no tap needed.
      if (s === 'active' && lockedRef.current && activeRef.current) setTimeout(() => void askRef.current(), 250);
    });
    return () => sub.remove();
  }, []);

  const showing = active && locked;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const activeRef = useRef(active);
  activeRef.current = active;
  const askRef = useRef(ask);
  askRef.current = ask;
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
            <Pressable testID="lock.unlock" onPress={() => void ask()} accessibilityLabel="Unlock with fingerprint" style={{ marginTop: 12, alignItems: 'center', gap: 10 }}>
              <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="fingerprint" size={40} color={p.accent} />
              </View>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.accent }}>Touch to unlock</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
