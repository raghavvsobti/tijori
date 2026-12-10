import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import * as LocalAuthentication from 'expo-local-authentication';
import { LockBackdrop } from '../components/lock-backdrop';
import { BrandMark, Icon } from '../components/ui';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { mix, useTheme } from './theme';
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
      {showing || (enabled && onboarded && supported === null) ? <LockView failed={failed} canUnlock={supported === true} onUnlock={() => void ask()} /> : null}
    </View>
  );
}

/** The lock screen itself. The themed designs lock behind the hero colour, Basic keeps its plain page. */
export function LockView({ failed, canUnlock, onUnlock }: { failed: boolean; canUnlock: boolean; onUnlock: () => void }) {
  const { p } = useTheme();
  const { height } = useWindowDimensions();
  const wall = p.modern ? p.hero[0] : p.bg;
  const ink = p.modern ? p.onHero : p.text;
  // Graphite and New Year have the accent as their wall, so the button turns to ink there.
  const same = p.modern && p.accent.toLowerCase() === wall.toLowerCase();
  const btn = same ? ink : p.accent;
  const onBtn = same ? wall : p.onAccent;
  const sub = p.modern ? mix(p.onHero, p.hero[0], 0.25) : p.sub;
  return (
    <View testID="lock.screen" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <LockBackdrop ink={ink} fill={wall} />
      <View style={{ alignItems: 'center', gap: 14, marginTop: -height * 0.1 }}>
        <BrandMark size={92} />
        <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: ink }}>Tijori is locked</Text>
        <Text style={{ fontSize: 15, lineHeight: 21, color: failed ? (p.modern ? p.heroBar : p.neg) : sub, textAlign: 'center', maxWidth: 260 }}>{failed ? 'That did not match. Try again.' : 'Use your fingerprint, face or phone PIN.'}</Text>
      </View>
      {canUnlock ? (
        <Pressable testID="lock.unlock" onPress={onUnlock} accessibilityLabel="Unlock with fingerprint" style={{ position: 'absolute', bottom: 72, alignItems: 'center', gap: 12 }}>
          <View style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 1.5, borderColor: ink, borderStyle: 'solid', opacity: 0.9, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: btn, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="fingerprint" size={38} color={onBtn} width={1.8} />
            </View>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '700', color: ink }}>Touch to unlock</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
