import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import * as LocalAuthentication from 'expo-local-authentication';
import { LockBackdrop } from '../components/lock-backdrop';
import { AcceptWave, DoorAura, DoorRipples, DoorSteel, HAS_LOCK_FX, SeamLight } from '../components/lock-fx';
import { DoorEdge, DoorFittings, DoorHardware, DoorShine, OPEN, OPEN_MS, SafeInside } from '../components/lock-door';
import { BrandMark, Icon } from '../components/ui';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { mix, useTheme } from './theme';
import { onHold } from './lock-hold';
import { deniedHaptic, tapHaptic } from './haptic';
import { BLOCK_SHOTS_KEY, LOCK_AFTER_KEY, lockClock, lockLook, shouldLock } from './lock-look';
import { setSecure } from '../modules/sms-reader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle as SvgCircle } from 'react-native-svg';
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
  const [after] = usePersisted<number>(settings, LOCK_AFTER_KEY, 0);
  const afterRef = useRef(after);
  afterRef.current = after;
  const leftAt = useRef<number | null>(null);
  const [blockShots] = usePersisted<boolean>(settings, BLOCK_SHOTS_KEY, false);
  useEffect(() => setSecure(blockShots), [blockShots]);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const [supported, setSupported] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  const [failed, setFailed] = useState(false);
  const asking = useRef(false);
  const [scanning, setScanning] = useState(false);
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
    setScanning(true);
    try {
      const ok = await unlock();
      setScanning(false);
      if (ok) {
        // The app is unlocked now. The door stays on screen a moment longer, only to swing open.
        setOpening(true);
        setLocked(false);
        if (soundRef.current) playUnlockSound();
        playUnlockHaptics();
        playOpen(open, () => setOpening(false));
      } else setFailed(true);
    } finally {
      setScanning(false);
      // the PIN screen hands back 'active' a moment after it closes
      setTimeout(() => {
        asking.current = false;
      }, 1000);
    }
  }, [open]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // The phone PIN screen and the camera also send Tijori to the background: don't lock for those.
      const lockNow = () => {
        setLocked(true);
        open.stopAnimation();
        open.setValue(0);
        setOpening(false);
      };
      if (s === 'background' && !asking.current && !onHold()) {
        // With a wait set, the door stays open for a short trip to another app.
        if (afterRef.current > 0 && !lockedRef.current) leftAt.current = Date.now();
        else lockNow();
      }
      if (s === 'active' && leftAt.current !== null) {
        const due = shouldLock(leftAt.current, Date.now(), afterRef.current);
        leftAt.current = null;
        if (due) lockNow();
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
      {showing || opening || demo || (enabled && onboarded && supported === null) ? (
        <LockView failed={failed} scanning={scanning} canUnlock={supported === true || demo} onUnlock={demo ? openDemo : () => void ask()} open={opening ? open : undefined} />
      ) : null}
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
  scanning,
  canUnlock,
  onUnlock,
  open,
}: {
  failed: boolean;
  /** True while the phone's own fingerprint sheet is up. It covers the lower half, so the mark shows the wait. */
  scanning?: boolean;
  canUnlock: boolean;
  onUnlock: () => void;
  /** 0 to 1 while the door opens: the dial turns, then the whole screen swings away on its left hinges. */
  open?: Animated.Value | undefined;
}) {
  const { p, design } = useTheme();
  const look = lockLook(p.modern ? design : 'basic');
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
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

  // The locked door is not a still picture. The parts arrive one after another, the button sends out slow rings,
  // a dashed ring turns round it, and a wrong fingerprint shakes the words.
  const native = Platform.OS !== 'web';
  const intro = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const glint = useRef(new Animated.Value(0)).current;
  const scan = useRef(new Animated.Value(0)).current;
  const [tap, setTap] = useState<{ x: number; y: number; n: number } | null>(null);
  const idle = !open;
  useEffect(() => {
    if (!idle) return;
    let loops: Animated.CompositeAnimation[] = [];
    let alive = true;
    const run = (reduce: boolean) => {
      if (!alive) return;
      if (reduce) return intro.setValue(1);
      intro.setValue(0);
      Animated.timing(intro, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: native }).start();
      loops = [
        Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2800, easing: Easing.out(Easing.quad), useNativeDriver: native })),
        Animated.loop(Animated.timing(orbit, { toValue: 1, duration: 18000, easing: Easing.linear, useNativeDriver: native })),
        // a line of light crosses the mark, then rests
        Animated.loop(
          Animated.sequence([
            Animated.delay(2600),
            Animated.timing(glint, { toValue: 1, duration: 850, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
            Animated.timing(glint, { toValue: 0, duration: 0, useNativeDriver: native }),
            Animated.delay(1800),
          ]),
        ),
      ];
      loops.forEach((l) => l.start());
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
    return () => {
      alive = false;
      loops.forEach((l) => l.stop());
    };
  }, [idle, intro, pulse, orbit, glint, native]);
  // while the phone checks the finger, an arc runs round the mark
  useEffect(() => {
    if (!scanning || !idle) return;
    scan.setValue(0);
    const loop = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [scanning, idle, scan, native]);
  // the clock on the door
  const [clock, setClock] = useState<ReturnType<typeof lockClock> | null>(() => (native ? lockClock(new Date()) : null));
  useEffect(() => {
    if (!idle) return;
    setClock(lockClock(new Date()));
    const id = setInterval(() => setClock(lockClock(new Date())), 10000);
    return () => clearInterval(id);
  }, [idle]);
  useEffect(() => {
    if (!failed) return;
    deniedHaptic();
    shake.setValue(0);
    Animated.timing(shake, { toValue: 1, duration: 420, easing: Easing.linear, useNativeDriver: native }).start();
  }, [failed, shake, native]);
  const back = Easing.out(Easing.back(1.6));
  const markIn = intro.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.55, 1, 1], easing: back });
  const markFade = intro.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
  const wordsIn = intro.interpolate({ inputRange: [0, 0.25, 0.7, 1], outputRange: [18, 18, 0, 0], easing: Easing.out(Easing.cubic) });
  const wordsFade = intro.interpolate({ inputRange: [0, 0.25, 0.7, 1], outputRange: [0, 0, 1, 1] });
  const btnIn = intro.interpolate({ inputRange: [0, 0.45, 1], outputRange: [44, 44, 0], easing: back });
  const btnFade = intro.interpolate({ inputRange: [0, 0.45, 0.85, 1], outputRange: [0, 0, 1, 1] });
  const shakeX = shake.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1], outputRange: [0, -12, 10, -7, 5, -2, 0] });
  const ring = (from: number) => ({
    scale: pulse.interpolate({ inputRange: [0, from, 1], outputRange: [1, 1, 1.85] }),
    opacity: pulse.interpolate({ inputRange: [0, from, from + 0.05, 1], outputRange: [0, 0, 0.5, 0] }),
  });
  const rings = [ring(0), ring(0.35)];
  const orbitTurn = orbit.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const scanTurn = scan.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const glintX = glint.interpolate({ inputRange: [0, 1], outputRange: [-70, 130] });
  const clockIn = intro.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-16, 0, 0], easing: Easing.out(Easing.cubic) });
  const redFlash = shake.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.2, 0] });
  const markCy = height * 0.45 - 63;
  // the web build draws this page ahead of time, at some other hour: it fills the line in once it runs
  const [greeting, setGreeting] = useState(() => (native ? greet(new Date().getHours()) : ' '));
  useEffect(() => setGreeting(greet(new Date().getHours())), []);
  return (
    <Animated.View
      testID="lock.screen"
      pointerEvents={open ? 'none' : 'auto'}
      onTouchStart={(e) => {
        if (!idle) return;
        tapHaptic();
        const { pageX, pageY } = e.nativeEvent;
        setTap((t) => ({ x: pageX, y: pageY, n: (t?.n ?? 0) + 1 }));
      }}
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
      <LockBackdrop ink={ink} fill={wall} spin={spin} idle={idle} />
      {p.modern && HAS_LOCK_FX ? <DoorSteel width={width} height={height} ink={ink} idle={idle} /> : null}
      {p.modern && HAS_LOCK_FX && idle ? <DoorAura width={width} height={height} cx={width / 2} cy={markCy} r={92} ink={ink} idle={idle} look={look} /> : null}
      {p.modern && HAS_LOCK_FX && idle ? <DoorRipples width={width} height={height} tap={tap} color={look.seam} /> : null}
      {p.modern && HAS_LOCK_FX && open ? <AcceptWave width={width} height={height} cx={width / 2} cy={markCy} ms={OPEN_MS * OPEN.turnA} look={look} /> : null}
      {clock ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: insets.top + 54, left: 0, right: 0, alignItems: 'center', ...(wordsOpacity ? { opacity: wordsOpacity } : { opacity: markFade, transform: [{ translateY: clockIn }] }) }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
            <Text testID="lock.clock" style={{ fontSize: 58, lineHeight: 62, fontWeight: '200', letterSpacing: -1.5, color: ink, fontVariant: ['tabular-nums'] }}>
              {clock.time}
            </Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: sub, marginBottom: 11 }}>{clock.half}</Text>
          </View>
          <Text style={{ fontSize: 14, fontWeight: '600', letterSpacing: 0.3, color: sub }}>{clock.date}</Text>
        </Animated.View>
      ) : null}
      <Animated.View style={{ alignItems: 'center', gap: 14, marginTop: -height * 0.1, transform: [{ translateX: shakeX }] }}>
        <Animated.View style={markGrow ? { opacity: markOpacity, transform: [{ scale: markGrow }] } : { opacity: markFade, transform: [{ scale: markIn }] }}>
          <View style={{ width: 92, height: 92, borderRadius: 22, overflow: 'hidden' }}>
            <BrandMark size={92} />
            {idle ? <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -20, width: 26, height: 132, backgroundColor: '#FFFFFF', opacity: 0.22, transform: [{ translateX: glintX }, { rotate: '20deg' }] }} /> : null}
          </View>
          {scanning && idle ? (
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -19, top: -19, width: 130, height: 130, transform: [{ rotate: scanTurn }] }}>
              <Svg width={130} height={130}>
                <SvgCircle cx={65} cy={65} r={62} fill="none" stroke={ink} strokeOpacity={0.18} strokeWidth={2} />
                <SvgCircle cx={65} cy={65} r={62} fill="none" stroke={look.seam} strokeWidth={3} strokeLinecap="round" strokeDasharray="96 294" />
              </Svg>
            </Animated.View>
          ) : null}
        </Animated.View>
        <Animated.View style={{ alignItems: 'center', gap: 10, ...(wordsOpacity ? { opacity: wordsOpacity } : { opacity: wordsFade, transform: [{ translateY: wordsIn }] }) }}>
          <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: sub }}>{greeting}</Text>
          <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: ink }}>Tijori is locked</Text>
          <Text style={{ fontSize: 15, lineHeight: 21, color: failed ? (p.modern ? p.heroBar : p.neg) : sub, textAlign: 'center', maxWidth: 260 }}>
            {failed ? 'That did not match. Try again.' : scanning ? 'Waiting for your fingerprint' : look.line}
          </Text>
        </Animated.View>
      </Animated.View>
      {canUnlock ? (
        <Animated.View style={{ position: 'absolute', bottom: 72, ...(wordsOpacity ? { opacity: wordsOpacity } : { opacity: btnFade, transform: [{ translateY: btnIn }] }) }}>
          <Pressable
            testID="lock.unlock"
            onPress={onUnlock}
            onPressIn={() => Animated.spring(press, { toValue: 0.92, useNativeDriver: native, speed: 40, bounciness: 0 }).start()}
            onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: native, speed: 16, bounciness: 12 }).start()}
            accessibilityLabel="Unlock with fingerprint"
            style={{ alignItems: 'center', gap: 14 }}
          >
            <Animated.View style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center', transform: [{ scale: press }] }}>
              {idle
                ? rings.map((r, k) => (
                    <Animated.View
                      key={k}
                      pointerEvents="none"
                      style={{ position: 'absolute', width: 92, height: 92, borderRadius: 46, borderWidth: 1.5, borderColor: failed ? (p.modern ? p.heroBar : p.neg) : ink, opacity: r.opacity, transform: [{ scale: r.scale }] }}
                    />
                  ))
                : null}
              <Animated.View pointerEvents="none" style={{ position: 'absolute', width: 112, height: 112, transform: [{ rotate: orbitTurn }] }}>
                <Svg width={112} height={112}>
                  <SvgCircle cx={56} cy={56} r={54} fill="none" stroke={ink} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="2 7" strokeLinecap="round" />
                  <SvgCircle cx={56} cy={2} r={2.5} fill={btn} />
                </Svg>
              </Animated.View>
              <View style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 1.5, borderColor: ink, opacity: 0.9, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: btn, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="fingerprint" size={38} color={onBtn} width={1.8} />
                </View>
              </View>
            </Animated.View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: ink }}>Touch to unlock</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: p.neg, opacity: redFlash }} />
      {p.modern ? <DoorFittings open={open} width={width} height={height} /> : null}
      {open ? <DoorHardware open={open} width={width} height={height} ink={ink} /> : null}
      {open ? <DoorShine open={open} width={width} height={height} /> : null}
      {shade ? <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: '#000000', opacity: shade }} /> : null}
      {open && seam && HAS_LOCK_FX ? (
        <Animated.View pointerEvents="none" style={{ ...fill, opacity: seam }}>
          <SeamLight width={width} height={height} color={look.seam} />
        </Animated.View>
      ) : null}
      {open ? <DoorEdge open={open} /> : null}
    </Animated.View>
  );
}

/** The small line above the title, by the hour on the phone's clock. */
export function greet(hour: number): string {
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}
