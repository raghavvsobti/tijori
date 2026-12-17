import { doorShutting } from './lock-hold';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import * as LocalAuthentication from 'expo-local-authentication';
import { LockBackdrop } from '../components/lock-backdrop';
import { AcceptWave, DoorAura, DoorRipples, DoorSteel, HAS_LOCK_FX, SeamLight } from '../components/lock-fx';
import { DoorEdge, DoorFittings, DoorHardware, DoorShine, OPEN, OPEN_MS, SafeInside, doorLayout } from '../components/lock-door';
import { useAppState } from './app-state';
import { usePersisted } from './persisted';
import { isTestMode } from './test-mode';
import { mix, useTheme } from './theme';
import { onHold } from './lock-hold';
import { deniedHaptic, tapHaptic } from './haptic';
import { BLOCK_SHOTS_KEY, LOCK_AFTER_KEY, LOCK_DOOR_KEY, greet, lockClock, lockDoor, lockLook, shouldLock, type LockDoorId } from './lock-look';
import { SLIDE, SlideLockView } from '../components/lock-slide';
import { setSecure } from '../modules/sms-reader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playUnlockHaptics, playUnlockSound, prepareUnlockSound } from './unlock-sound';

export { withoutLock } from './lock-hold';
export { greet } from './lock-look';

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

const askPhone = () => LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Tijori', cancelLabel: 'Cancel', disableDeviceFallback: false });

export async function unlock(): Promise<boolean> {
  let r = await askPhone();
  // Android: a fingerprint sheet that closed without an answer (the app left the screen under it) leaves the
  // phone thinking one is still up. Then every new ask ends at once with app_cancel and no sheet shows.
  // Clear the old one and ask again.
  if (!r.success && r.error === 'app_cancel') {
    await LocalAuthentication.cancelAuthenticate().catch(() => undefined);
    await new Promise((done) => setTimeout(done, 400));
    r = await askPhone();
  }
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
  const [savedDoor] = usePersisted<string>(settings, LOCK_DOOR_KEY, 'wheel');
  const slides = lockDoor(savedDoor) === 'slide';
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
    } catch {
      setFailed(true);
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
        doorShutting();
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
  // Behind the sliding door the app waits a little to the right and draws level as the door rolls off.
  const drift = open.interpolate({ inputRange: [0, SLIDE.go, SLIDE.land, 1], outputRange: [26, 26, 0, 0], easing: Easing.out(Easing.cubic) });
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
      <Animated.View style={{ flex: 1, ...(opening ? { transform: slides ? [{ translateX: drift }] : [{ scale: settle }] } : {}) }}>{children}</Animated.View>
      {opening && !slides ? <SafeInside open={open} width={win.width} height={win.height} /> : null}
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

export interface LockViewProps {
  /** The web app draws the door across the whole browser window, which its pages never see the true size of. */
  size?: { width: number; height: number } | undefined;
  /** True where the door opens with a click, not a fingerprint: the web app. */
  click?: boolean | undefined;
  failed: boolean;
  /** True while the phone's own fingerprint sheet is up. It covers the lower half, so the mark shows the wait. */
  scanning?: boolean;
  canUnlock: boolean;
  onUnlock: () => void;
  /** 0 to 1 while the door opens. */
  open?: Animated.Value | undefined;
  /** True for a picture of the door, as in the chooser: nothing in it takes a touch. */
  still?: boolean | undefined;
  /** Which door to draw. Left out, it is the one chosen in Settings. */
  door?: LockDoorId | undefined;
}

/** The lock screen, in the door design the user chose. */
export function LockView(props: LockViewProps) {
  const { settings } = useAppState();
  const [saved] = usePersisted<string>(settings, LOCK_DOOR_KEY, 'wheel');
  return (props.door ?? lockDoor(saved)) === 'slide' ? <SlideLockView {...props} /> : <WheelLockView {...props} />;
}

/** The vault wheel door. The themed designs lock behind the hero colour, Basic keeps its plain page. */
function WheelLockView({ failed, scanning, canUnlock, onUnlock, open, size, click, still }: LockViewProps) {
  const { p, design } = useTheme();
  const look = lockLook(p.modern ? design : 'basic');
  const win = useWindowDimensions();
  const height = size?.height ?? win.height;
  const insets = useSafeAreaInsets();
  const wall = p.modern ? p.hero[0] : p.bg;
  const ink = p.modern ? p.onHero : p.text;
  const sub = p.modern ? mix(p.onHero, p.hero[0], 0.25) : p.sub;
  const width = size?.width ?? win.width;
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
      Animated.timing(intro, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: native }).start();
      loops = [
        Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2800, easing: Easing.out(Easing.quad), useNativeDriver: native })),
        // the dial idles: a number forward, a rest, two back, a rest, home
        Animated.loop(Animated.timing(orbit, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: native })),
      ];
      loops.forEach((l) => l.start());
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
    return () => {
      alive = false;
      loops.forEach((l) => l.stop());
    };
  }, [idle, intro, pulse, orbit, native]);
  // while the phone checks the finger, an arc runs round the wheel and the dial hunts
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
  const wordsIn = intro.interpolate({ inputRange: [0, 0.3, 0.7, 1], outputRange: [14, 14, 0, 0], easing: Easing.out(Easing.cubic) });
  const wordsFade = intro.interpolate({ inputRange: [0, 0.3, 0.7, 1], outputRange: [0, 0, 1, 1] });
  const shakeX = shake.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1], outputRange: [0, -12, 10, -7, 5, -2, 0] });
  const ease = Easing.inOut(Easing.cubic);
  const idleTurn = orbit.interpolate({ inputRange: [0, 0.14, 0.24, 0.42, 0.56, 0.74, 0.84, 1], outputRange: ['0deg', '0deg', '36deg', '36deg', '-36deg', '-36deg', '0deg', '0deg'], easing: ease });
  const scanTurn = scan.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const clockFade = intro.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
  const clockIn = intro.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-16, 0, 0], easing: Easing.out(Easing.cubic) });
  const redFlash = shake.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.2, 0] });
  const door = doorLayout(width, height);
  const small = height < 700;
  // the web build draws this page ahead of time, at some other hour: it fills the line in once it runs
  const [greeting, setGreeting] = useState(() => (native ? greet(new Date().getHours()) : ' '));
  useEffect(() => setGreeting(greet(new Date().getHours())), []);
  return (
    <Animated.View
      testID={still ? undefined : 'lock.screen'}
      pointerEvents={open || still ? 'none' : 'auto'}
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
      <LockBackdrop ink={ink} fill={wall} spin={spin} idle={idle} size={size} />
      {p.modern && HAS_LOCK_FX ? <DoorSteel width={width} height={height} ink={ink} idle={idle} /> : null}
      {p.modern && HAS_LOCK_FX && idle ? <DoorAura width={width} height={height} cx={door.cx} cy={door.dialY} r={door.dial / 2} ink={ink} idle={idle} look={look} /> : null}
      {p.modern ? <DoorFittings open={open} width={width} height={height} /> : null}
      <DoorHardware open={open} width={width} height={height} ink={ink} intro={intro} press={press} shake={shake} pulse={pulse} idleTurn={idleTurn} scanTurn={scanTurn} scanning={scanning} />
      {p.modern && HAS_LOCK_FX && idle ? <DoorRipples width={width} height={height} tap={tap} color={look.seam} /> : null}
      {p.modern && HAS_LOCK_FX && open ? <AcceptWave width={width} height={height} cx={door.cx} cy={door.wheelY} ms={OPEN_MS * OPEN.turnA} look={look} /> : null}
      {clock ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: insets.top + (small ? 18 : 30), left: 0, right: 0, alignItems: 'center', ...(wordsOpacity ? { opacity: wordsOpacity } : { opacity: clockFade, transform: [{ translateY: clockIn }] }) }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 5 }}>
            <Text testID="lock.clock" style={{ fontSize: small ? 38 : 46, lineHeight: small ? 42 : 50, fontWeight: '200', letterSpacing: -1.2, color: ink, fontVariant: ['tabular-nums'] }}>
              {clock.time}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: sub, marginBottom: small ? 7 : 9 }}>{clock.half}</Text>
          </View>
          <Text style={{ fontSize: 13, fontWeight: '600', letterSpacing: 0.3, color: sub }}>{clock.date}</Text>
        </Animated.View>
      ) : null}
      {/* the words stand between the dial and the wheel */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: door.wordsY - 44,
          height: 88,
          alignItems: 'center',
          justifyContent: 'center',
          gap: small ? 3 : 6,
          ...(wordsOpacity ? { opacity: wordsOpacity } : { opacity: wordsFade, transform: [{ translateY: wordsIn }, { translateX: shakeX }] }),
        }}
      >
        <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: sub }}>{greeting}</Text>
        <Text style={{ fontSize: small ? 22 : 25, fontWeight: '800', letterSpacing: -0.5, color: ink }}>Tijori is locked</Text>
        <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 19, color: failed ? (p.modern ? p.heroBar : p.neg) : sub, textAlign: 'center', paddingHorizontal: 28 }}>
          {failed ? 'That did not match. Try the wheel again.' : scanning ? 'Waiting for your fingerprint' : click ? 'Turn the wheel to open. Click it, or press Enter.' : canUnlock ? look.line : 'Checking this phone’s lock'}
        </Text>
      </Animated.View>
      {/* the wheel is the button: its hub carries the fingerprint */}
      {canUnlock && idle && !still ? (
        <Pressable
          testID="lock.unlock"
          onPress={onUnlock}
          onPressIn={() => Animated.spring(press, { toValue: 0.94, useNativeDriver: native, speed: 40, bounciness: 0 }).start()}
          onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: native, speed: 16, bounciness: 12 }).start()}
          accessibilityRole="button"
          accessibilityLabel={click ? 'Open Tijori' : 'Unlock with fingerprint'}
          style={{ position: 'absolute', left: door.cx - door.wheel / 2, top: door.wheelY - door.wheel / 2, width: door.wheel, height: door.wheel, borderRadius: door.wheel / 2 }}
        />
      ) : null}
      <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: p.neg, opacity: redFlash }} />
      {open ? <DoorShine open={open} width={width} height={height} /> : null}
      {shade ? <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: '#000000', opacity: shade }} /> : null}
      {open && seam && HAS_LOCK_FX ? (
        <Animated.View pointerEvents="none" style={{ ...fill, opacity: seam }}>
          <SeamLight width={width} height={height} color={look.seam} />
        </Animated.View>
      ) : null}
      {open ? <DoorEdge open={open} /> : null}
      {open ? <DoorDust open={open} cx={door.cx} cy={door.wheelY} reach={Math.min(width, height) * 0.46} colors={[look.seam, '#F6DC8A', '#D9A93A', '#FFF3C4']} /> : null}
    </Animated.View>
  );
}

// Where each grain of the burst flies: a fixed scatter, so the opening looks the same every time and costs nothing to work out.
const DUST = Array.from({ length: 30 }, (_, i) => {
  const a = (i / 30) * Math.PI * 2 + (i % 3) * 0.21;
  const far = 0.45 + ((i * 37) % 55) / 100;
  return { dx: Math.cos(a) * far, dy: Math.sin(a) * far, s: 3 + (i % 4), late: ((i * 13) % 10) / 100, c: i % 4 };
});

/** As the bolts let go, a puff of gold dust leaves the wheel, flies outward, sinks a little and is gone. */
function DoorDust({ open, cx, cy, reach, colors }: { open: Animated.Value; cx: number; cy: number; reach: number; colors: string[] }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {DUST.map((d, i) => {
        const from = OPEN.turnC + d.late;
        const to = Math.min(0.97, from + 0.34);
        const range = [0, from, to, 1];
        const x = open.interpolate({ inputRange: range, outputRange: [0, 0, d.dx * reach, d.dx * reach], easing: Easing.out(Easing.cubic) });
        const y = open.interpolate({ inputRange: range, outputRange: [0, 0, d.dy * reach + reach * 0.18, d.dy * reach + reach * 0.18], easing: Easing.out(Easing.quad) });
        const fade = open.interpolate({ inputRange: [0, from, from + 0.03, to - 0.08, to, 1], outputRange: [0, 0, 1, 0.9, 0, 0] });
        const grow = open.interpolate({ inputRange: range, outputRange: [0.4, 0.4, 1, 1] });
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: cx - d.s / 2,
              top: cy - d.s / 2,
              width: d.s,
              height: d.s,
              borderRadius: d.s / 2,
              backgroundColor: colors[d.c % colors.length],
              opacity: fade,
              transform: [{ translateX: x }, { translateY: y }, { scale: grow }],
            }}
          />
        );
      })}
    </View>
  );
}
