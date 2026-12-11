import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import * as LocalAuthentication from 'expo-local-authentication';
import { LockBackdrop } from '../components/lock-backdrop';
import { DoorSteel, HAS_LOCK_FX, SeamLight } from '../components/lock-fx';
import { DoorEdge, DoorFittings, DoorHardware, DoorShine, OPEN, OPEN_MS, SafeInside } from '../components/lock-door';
import { BrandMark, Icon } from '../components/ui';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { mix, useTheme } from './theme';
import { onHold } from './lock-hold';
import { playUnlockHaptics, playUnlockSound, prepareUnlockSound } from './unlock-sound';

export { withoutLock } from './lock-hold';

export const APP_LOCK_KEY = 'appLock';
export const UNLOCK_SOUND_KEY = 'unlockSound';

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
  const [sound] = usePersisted<boolean>(settings, UNLOCK_SOUND_KEY, true);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const [supported, setSupported] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  const [failed, setFailed] = useState(false);
  const asking = useRef(false);
  const [opening, setOpening] = useState(false);
  const open = useRef(new Animated.Value(0)).current;
  const active = enabled && onboarded && supported === true;

  useEffect(() => {
    void canLock().then(setSupported);
  }, []);
  useEffect(() => {
    if (active && sound) prepareUnlockSound();
  }, [active, sound]);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setFailed(false);
    try {
      if (await unlock()) {
        // The app is unlocked now. The door stays on screen a moment longer, only to swing open.
        setOpening(true);
        setLocked(false);
        if (soundRef.current) playUnlockSound();
        playUnlockHaptics();
        playOpen(open, () => setOpening(false));
      } else setFailed(true);
    } finally {
      // the PIN screen hands back 'active' a moment after it closes
      setTimeout(() => {
        asking.current = false;
      }, 1000);
    }
  }, [open]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // The phone PIN screen and the camera also send Tijori to the background: don't lock for those.
      if (s === 'background' && !asking.current && !onHold()) {
        setLocked(true);
        open.stopAnimation();
        open.setValue(0);
        setOpening(false);
      }
      // Coming back to a locked app asks for the fingerprint straight away, no tap needed.
      if (s === 'active' && lockedRef.current && activeRef.current) setTimeout(() => void askRef.current(), 250);
    });
    return () => sub.remove();
  }, [open]);

  // What is inside the safe: a warm light as the door cracks open, and the app easing forward into place.
  const settle = open.interpolate({ inputRange: [0, OPEN.swing + 0.08, 0.96, 1], outputRange: [0.86, 0.86, 1.012, 1], easing: Easing.out(Easing.cubic) });
  const win = useWindowDimensions();

  // Test builds on the web have no fingerprint: a 'tijori-test-lock' event shows the lock so the opening can be watched.
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (!isTestMode() || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = () => setDemo(true);
    window.addEventListener('tijori-test-lock', on);
    return () => window.removeEventListener('tijori-test-lock', on);
  }, []);
  const openDemo = () => {
    setOpening(true);
    setDemo(false);
    playOpen(open, () => setOpening(false));
  };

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
      <Animated.View style={{ flex: 1, ...(opening ? { transform: [{ scale: settle }] } : {}) }}>{children}</Animated.View>
      {opening ? <SafeInside open={open} width={win.width} height={win.height} /> : null}
      {showing || opening || demo || (enabled && onboarded && supported === null) ? <LockView failed={failed} canUnlock={supported === true || demo} onUnlock={demo ? openDemo : () => void ask()} open={opening ? open : undefined} /> : null}
    </View>
  );
}

/** Runs the door-opening effect from 0 to 1, then calls `done`. With reduced motion on, it is a short fade. */
export function playOpen(open: Animated.Value, done: () => void): void {
  open.setValue(0);
  const run = (reduce: boolean) => {
    if (reduce) open.setValue(0.92);
    Animated.timing(open, { toValue: 1, duration: reduce ? 180 : OPEN_MS, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }).start(() => done());
  };
  AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
}

/** The lock screen itself. The themed designs lock behind the hero colour, Basic keeps its plain page. */
export function LockView({
  failed,
  canUnlock,
  onUnlock,
  open,
}: {
  failed: boolean;
  canUnlock: boolean;
  onUnlock: () => void;
  /** 0 to 1 while the door opens: the dial turns, then the whole screen swings away on its left hinges. */
  open?: Animated.Value | undefined;
}) {
  const { p } = useTheme();
  const { height } = useWindowDimensions();
  const wall = p.modern ? p.hero[0] : p.bg;
  const ink = p.modern ? p.onHero : p.text;
  // Graphite and New Year have the accent as their wall, so the button turns to ink there.
  const same = p.modern && p.accent.toLowerCase() === wall.toLowerCase();
  const btn = same ? ink : p.accent;
  const onBtn = same ? wall : p.onAccent;
  const sub = p.modern ? mix(p.onHero, p.hero[0], 0.25) : p.sub;
  const { width } = useWindowDimensions();
  // The rings behind turn with the dial. Then a small jolt as the lever drops, and the door swings away on its left hinges.
  const spin = open?.interpolate({ inputRange: [0, OPEN.zoom, OPEN.turnA, OPEN.turnB, 1], outputRange: ['0deg', '0deg', '-60deg', '-20deg', '-20deg'], easing: Easing.inOut(Easing.quad) });
  // The door first comes off its seal and stands a hand's width open, then swings wide, a touch too far, and settles.
  const swing = open?.interpolate({
    inputRange: [0, OPEN.swing, OPEN.swing + 0.04, OPEN.swing + 0.08, OPEN.swing + 0.15, OPEN.swing + 0.23, OPEN.swing + 0.31, OPEN.swing + 0.37, 1],
    outputRange: ['0deg', '0deg', '-6deg', '-7.5deg', '-24deg', '-56deg', '-86deg', '-103deg', '-100deg'],
  });
  const jolt = open?.interpolate({ inputRange: [0, OPEN.lever - 0.02, OPEN.lever, OPEN.lever + 0.02, OPEN.lever + 0.04, OPEN.lever + 0.06, 1], outputRange: [0, 0, 7, -4, 2, 0, 0] });
  const drop = open?.interpolate({ inputRange: [0, OPEN.lever - 0.02, OPEN.lever, OPEN.lever + 0.03, OPEN.lever + 0.06, 1], outputRange: [0, 0, 5, -2, 0, 0] });
  const doorOpacity = open?.interpolate({ inputRange: [0, 0.92, 1], outputRange: [1, 1, 0] });
  const wordsOpacity = open?.interpolate({ inputRange: [0, OPEN.zoom * 0.7, 1], outputRange: [1, 0, 0] });
  const markOpacity = open?.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [1, 0, 0] });
  const markGrow = open?.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [1, 2.4, 2.4], easing: Easing.out(Easing.cubic) });
  const shade = open?.interpolate({ inputRange: [0, OPEN.swing, 1], outputRange: [0, 0, 0.38] });
  // light leaks round the door as the bolts pull back, and is gone once the door has turned away
  const seam = open?.interpolate({ inputRange: [0, OPEN.turnC, OPEN.swing, OPEN.swing + 0.1, OPEN.swing + 0.24, 1], outputRange: [0, 0, 0.7, 1, 0, 0] });
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <Animated.View
      testID="lock.screen"
      pointerEvents={open ? 'none' : 'auto'}
      style={{
        ...fill,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        overflow: 'hidden',
        transformOrigin: 'left center',
        ...(open ? { opacity: doorOpacity, transform: [{ perspective: 1400 }, { translateX: jolt! }, { translateY: drop! }, { rotateY: swing! }] } : {}),
      }}
    >
      <LockBackdrop ink={ink} fill={wall} spin={spin} />
      {p.modern && HAS_LOCK_FX ? <DoorSteel width={width} height={height} ink={ink} idle={!open} /> : null}
      <View style={{ alignItems: 'center', gap: 14, marginTop: -height * 0.1 }}>
        <Animated.View style={markGrow ? { opacity: markOpacity, transform: [{ scale: markGrow }] } : undefined}>
          <BrandMark size={92} />
        </Animated.View>
        <Animated.View style={{ alignItems: 'center', gap: 14, ...(wordsOpacity ? { opacity: wordsOpacity } : {}) }}>
          <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: ink }}>Tijori is locked</Text>
          <Text style={{ fontSize: 15, lineHeight: 21, color: failed ? (p.modern ? p.heroBar : p.neg) : sub, textAlign: 'center', maxWidth: 260 }}>
            {failed ? 'That did not match. Try again.' : 'Use your fingerprint, face or phone PIN.'}
          </Text>
        </Animated.View>
      </View>
      {canUnlock ? (
        <Animated.View style={{ position: 'absolute', bottom: 72, ...(wordsOpacity ? { opacity: wordsOpacity } : {}) }}>
          <Pressable testID="lock.unlock" onPress={onUnlock} accessibilityLabel="Unlock with fingerprint" style={{ alignItems: 'center', gap: 12 }}>
            <View style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 1.5, borderColor: ink, borderStyle: 'solid', opacity: 0.9, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: btn, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="fingerprint" size={38} color={onBtn} width={1.8} />
              </View>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: ink }}>Touch to unlock</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      {p.modern ? <DoorFittings open={open} width={width} height={height} /> : null}
      {open ? <DoorHardware open={open} width={width} height={height} ink={ink} /> : null}
      {open ? <DoorShine open={open} width={width} height={height} /> : null}
      {shade ? <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: '#000000', opacity: shade }} /> : null}
      {open && seam && HAS_LOCK_FX ? (
        <Animated.View pointerEvents="none" style={{ ...fill, opacity: seam }}>
          <SeamLight width={width} height={height} />
        </Animated.View>
      ) : null}
      {open ? <DoorEdge open={open} /> : null}
    </Animated.View>
  );
}
