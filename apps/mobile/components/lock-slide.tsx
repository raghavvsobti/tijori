import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Text } from './text';
import { AcceptWave, DoorRipples, DoorSteel, HAS_LOCK_FX } from './lock-fx';
import { OPEN, OPEN_MS } from './lock-door';
import { deniedHaptic, tapHaptic } from '../lib/haptic';
import { drumFaces, greet, lockClock, lockLook } from '../lib/lock-look';
import { ICONS, mix, useTheme } from '../lib/theme';
import type { LockViewProps } from '../lib/app-lock';

/**
 * When each part of the strongroom door moves, as shares of the opening (0 to 1). The four drums land on the same beats
 * as the wheel door's combination, so the unlock sound and the knocks in the hand fit both doors.
 */
export const SLIDE = { spin: 0.04, stops: [OPEN.turnA, OPEN.turnB, OPEN.turnC, OPEN.lever], bolts: OPEN.turnC, go: OPEN.swing, land: 0.925 } as const;

const BRASS = ['#FFF3C4', '#D9A93A', '#F6DC8A', '#9A6E14', '#E2BC5A'];
const FACE = '#131416';
const WORD = ['O', 'P', 'E', 'N'];
// What rolls past in each drum: a few numbers on the way to the time, then more on the way to the letter.
const BEFORE = 5;
const AFTER = 8;
const roll = (i: number, n: number) => String((i * 7 + n * 3 + 1) % 10);
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

function Brass({ id, across }: { id: string; across?: boolean }) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2={across ? '0' : '1'}>
      {BRASS.map((c, i) => (
        <Stop key={i} offset={i / (BRASS.length - 1)} stopColor={c} />
      ))}
    </LinearGradient>
  );
}

/** Where the parts of the strongroom door sit, for a door of this size. */
export function slideLayout(width: number, height: number, top = 0, bottom = 0) {
  const small = height < 700;
  const col = Math.min(width, 440);
  const cx = width / 2;
  const railY = top + (small ? 12 : 18);
  const cell = Math.max(40, Math.min(66, (col - 64 - 3 * 8 - 20) / 4));
  const cellH = Math.round(cell * 1.34);
  const drumsY = railY + (small ? 74 : Math.max(96, height * 0.15));
  const plate = Math.max(96, Math.min(132, Math.min(width, height) * 0.3));
  const plateY = Math.min(height - bottom - plate / 2 - (small ? 64 : 92), drumsY + cellH + (small ? 190 : Math.max(250, height * 0.36)));
  const wordsY = (drumsY + cellH + 34 + plateY - plate / 2) / 2;
  const reach = Math.min(width * 0.3, 250);
  return { small, cx, railY, cell, cellH, drumsY, plate, plateY, wordsY, wheels: [cx - reach, cx + reach], wheelR: 13, travel: width + 96 };
}

/** One number drum behind its little window. The strip inside rolls up: first to the time, then to its letter. */
function Drum({ w, h, face, letter, index, intro, open }: { w: number; h: number; face: string; letter: string; index: number; intro: Animated.Value; open?: Animated.Value | undefined }) {
  const stop = SLIDE.stops[index]!;
  const a = 0.08 + index * 0.1;
  const inY = intro.interpolate({ inputRange: [0, a, Math.min(0.98, a + 0.5), 1], outputRange: [0, 0, -BEFORE * h, -BEFORE * h], easing: Easing.out(Easing.cubic) });
  // a touch past the letter, then back: the drum has weight
  const outY = open?.interpolate({ inputRange: [0, SLIDE.spin, stop - 0.012, stop + 0.02, 1], outputRange: [0, 0, -(AFTER + 1.1) * h, -(AFTER + 1) * h, -(AFTER + 1) * h], easing: Easing.out(Easing.quad) });
  const glow = open?.interpolate({ inputRange: [0, stop - 0.01, stop + 0.02, 1], outputRange: [0, 0, 1, 1] });
  const size = Math.round(h * 0.6);
  const cells = [...Array.from({ length: BEFORE }, (_, n) => roll(index, n)), face, ...Array.from({ length: AFTER }, (_, n) => roll(index + 4, n)), letter];
  return (
    <View style={{ width: w + 6, height: h + 6, borderRadius: 9, overflow: 'hidden' }}>
      <Svg width={w + 6} height={h + 6} style={{ position: 'absolute' }}>
        <Defs>
          <Brass id={`slideDrum${index}`} />
        </Defs>
        <Rect width={w + 6} height={h + 6} rx={9} fill={`url(#slideDrum${index})`} />
      </Svg>
      <View style={{ position: 'absolute', left: 3, top: 3, width: w, height: h, borderRadius: 6, overflow: 'hidden', backgroundColor: FACE }}>
        <Animated.View style={{ transform: [{ translateY: outY ? Animated.add(inY, outY) : inY }] }}>
          {cells.map((c, n) => (
            <View key={n} style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: size, lineHeight: size * 1.12, fontWeight: '700', color: n === cells.length - 1 ? '#F6DC8A' : '#F3F0E6', fontVariant: ['tabular-nums'] }}>{c}</Text>
            </View>
          ))}
        </Animated.View>
        {/* the drum is round: dark at the top and the foot of the window */}
        <Svg width={w} height={h} style={{ position: 'absolute' }} pointerEvents="none">
          <Defs>
            <LinearGradient id={`slideCurve${index}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.78} />
              <Stop offset="0.28" stopColor="#000000" stopOpacity={0} />
              <Stop offset="0.72" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.78} />
            </LinearGradient>
          </Defs>
          <Rect width={w} height={h} fill={`url(#slideCurve${index})`} />
          <Rect y={h / 2 - 0.5} width={w} height={1} fill="#FFFFFF" fillOpacity={0.07} />
        </Svg>
        {glow ? <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: '#F6DC8A', opacity: Animated.multiply(glow, 0.1) }} /> : null}
      </View>
    </View>
  );
}

/** A trolley wheel that carries the door along the rail. */
function Trolley({ r }: { r: number }) {
  return (
    <Svg width={r * 2} height={r * 2} viewBox="0 0 100 100">
      <Defs>
        <Brass id="slideWheel" />
      </Defs>
      <Circle cx={50} cy={50} r={48} fill="url(#slideWheel)" />
      <Circle cx={50} cy={50} r={48} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={3} />
      <Circle cx={50} cy={50} r={30} fill="#2A2C2F" />
      {/* spokes, so the rolling shows */}
      <Path d="M50 22V78M22 50H78M30 30L70 70M70 30L30 70" stroke="#D9A93A" strokeWidth={7} strokeLinecap="round" />
      <Circle cx={50} cy={50} r={11} fill="url(#slideWheel)" />
    </Svg>
  );
}

/** The plate the thumb goes on: brass, dished, with the fingerprint cut into it. */
function Plate({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="slidePlate" />
        <Brass id="slidePlateIn" across />
      </Defs>
      <Circle cx={50} cy={52} r={47} fill="#000000" fillOpacity={0.28} />
      <Circle cx={50} cy={50} r={47} fill="url(#slidePlate)" />
      <Circle cx={50} cy={50} r={47} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={1} />
      <Circle cx={50} cy={50} r={38.5} fill="#2A2C2F" />
      <Circle cx={50} cy={50} r={35.5} fill="url(#slidePlateIn)" />
      <Circle cx={50} cy={50} r={35.5} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={1} />
      <Path d="M22 40A30 30 0 0 1 58 21" fill="none" stroke="#FFFFFF" strokeOpacity={0.3} strokeWidth={4} strokeLinecap="round" />
      {/* four screws */}
      {[45, 135, 225, 315].map((a) => (
        <Circle key={a} cx={50 + Math.cos((a * Math.PI) / 180) * 42.7} cy={50 + Math.sin((a * Math.PI) / 180) * 42.7} r={1.7} fill="#5A3F08" fillOpacity={0.7} />
      ))}
    </Svg>
  );
}

/** A locking bolt: a steel bar with a brass collar, shot into the frame on the right. */
function Bolt({ length, thick }: { length: number; thick: number }) {
  return (
    <Svg width={length} height={thick} viewBox={`0 0 ${length} ${thick}`}>
      <Defs>
        <LinearGradient id="slideBolt" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F4F4F0" />
          <Stop offset="0.45" stopColor="#A9ACA8" />
          <Stop offset="1" stopColor="#5C5F5E" />
        </LinearGradient>
        <LinearGradient id="slideCollar" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFF3C4" />
          <Stop offset="0.5" stopColor="#D9A93A" />
          <Stop offset="1" stopColor="#8A6212" />
        </LinearGradient>
      </Defs>
      <Rect x={thick * 0.6} y={thick * 0.2} width={length - thick * 0.6} height={thick * 0.6} rx={thick * 0.18} fill="url(#slideBolt)" />
      <Rect x={0} y={0} width={thick * 1.1} height={thick} rx={thick * 0.25} fill="url(#slideCollar)" />
    </Svg>
  );
}

// Sparks off the trolley wheels as the door rolls: a fixed scatter, the same every time.
const SPARKS = Array.from({ length: 14 }, (_, i) => ({ wheel: i % 2, late: ((i * 17) % 22) / 100, far: 26 + ((i * 29) % 46), fall: 8 + ((i * 13) % 30), size: 2 + (i % 3) }));

/**
 * The strongroom door. A steel slab hangs from a rail on two trolley wheels. Four number drums show the time while it is
 * locked. Opening: the drums roll round and spell OPEN one letter at a time, the bolts pull back out of the frame, and the
 * whole door rolls away to the left on its wheels, with the app standing behind it.
 */
export function SlideLockView({ failed, scanning, canUnlock, onUnlock, open, size, click, still }: LockViewProps) {
  const { p, design } = useTheme();
  const look = lockLook(p.modern ? design : 'basic');
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = size?.width ?? win.width;
  const height = size?.height ?? win.height;
  const wall = p.modern ? p.hero[0] : p.bg;
  const ink = p.modern ? p.onHero : p.text;
  const sub = p.modern ? mix(p.onHero, p.hero[0], 0.25) : p.sub;
  const L = slideLayout(width, height, insets.top, insets.bottom);
  const native = Platform.OS !== 'web';
  const idle = !open;

  const intro = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const scan = useRef(new Animated.Value(0)).current;
  const [tap, setTap] = useState<{ x: number; y: number; n: number } | null>(null);
  useEffect(() => {
    if (!idle) return;
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    const run = (reduce: boolean) => {
      if (!alive) return;
      if (reduce) return intro.setValue(1);
      intro.setValue(0);
      Animated.timing(intro, { toValue: 1, duration: 1300, easing: Easing.linear, useNativeDriver: native }).start();
      loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: native }));
      loop.start();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
    return () => {
      alive = false;
      loop?.stop();
    };
  }, [idle, intro, pulse, native]);
  useEffect(() => {
    if (!scanning || !idle) return;
    scan.setValue(0);
    const loop = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [scanning, idle, scan, native]);
  useEffect(() => {
    if (!failed) return;
    deniedHaptic();
    shake.setValue(0);
    Animated.timing(shake, { toValue: 1, duration: 420, easing: Easing.linear, useNativeDriver: native }).start();
  }, [failed, shake, native]);
  // the web build draws this page ahead of time, at some other hour: the drums and the greeting fill in once it runs
  const [clock, setClock] = useState<ReturnType<typeof lockClock> | null>(() => (native ? lockClock(new Date()) : null));
  const [greeting, setGreeting] = useState(() => (native ? greet(new Date().getHours()) : ' '));
  useEffect(() => {
    setGreeting(greet(new Date().getHours()));
    if (!idle) return;
    setClock(lockClock(new Date()));
    const id = setInterval(() => setClock(lockClock(new Date())), 10000);
    return () => clearInterval(id);
  }, [idle]);
  const faces = drumFaces(clock?.time ?? '');

  // The door rolls: slow off the mark, quick through the middle, and it stops dead against the buffer.
  const at = [0, SLIDE.go, SLIDE.go + 0.05, SLIDE.go + 0.13, SLIDE.go + 0.22, SLIDE.go + 0.3, SLIDE.land, 1];
  const share = [0, 0, -0.03, -0.17, -0.5, -0.86, -1, -1];
  const slide = open?.interpolate({ inputRange: at, outputRange: share.map((s) => s * L.travel) });
  const turn = open?.interpolate({ inputRange: at, outputRange: share.map((s) => `${((s * L.travel) / L.wheelR) * (180 / Math.PI)}deg`) });
  // the knock as the last bolt comes home, felt through the whole door
  const knock = open?.interpolate({ inputRange: [0, SLIDE.stops[3] - 0.02, SLIDE.stops[3], SLIDE.stops[3] + 0.025, SLIDE.stops[3] + 0.05, 1], outputRange: [0, 0, 4, -2, 0, 0] });
  const wordsOut = open?.interpolate({ inputRange: [0, 0.08, 1], outputRange: [1, 0, 0] });
  const railOut = open?.interpolate({ inputRange: [0, SLIDE.land - 0.06, 1], outputRange: [1, 1, 0] });
  const seam = open?.interpolate({ inputRange: [0, SLIDE.bolts, SLIDE.go, 1], outputRange: [0, 0, 1, 1] });
  const lamp = open?.interpolate({ inputRange: [0, 0.03, 1], outputRange: [0, 1, 1] });
  const wordsIn = intro.interpolate({ inputRange: [0, 0.35, 0.75, 1], outputRange: [14, 14, 0, 0], easing: Easing.out(Easing.cubic) });
  const wordsFade = intro.interpolate({ inputRange: [0, 0.35, 0.75, 1], outputRange: [0, 0, 1, 1] });
  const shakeX = shake.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1], outputRange: [0, -12, 10, -7, 5, -2, 0] });
  const redFlash = shake.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.2, 0] });
  const blink = pulse.interpolate({ inputRange: [0, 0.5, 0.56, 1], outputRange: [1, 1, 0.25, 0.25] });
  const ring = (from: number) => ({
    opacity: pulse.interpolate({ inputRange: [0, from, Math.min(0.99, from + 0.55), 1], outputRange: [0, 0.5, 0, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, from, Math.min(0.99, from + 0.55), 1], outputRange: [1, 1, 1.5, 1.5] }) }],
  });
  const scanTurn = scan.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const drumsW = L.cell * 4 + 24 + 3 * 8 + 20;
  const boltLen = Math.max(54, Math.min(92, width * 0.16));
  const bolts = [L.plateY - L.plate * 0.62, L.plateY, L.plateY + L.plate * 0.62];
  const line = failed
    ? 'That did not match. Press the plate again.'
    : scanning
      ? 'Waiting for your fingerprint'
      : click
        ? 'Press the plate to open. Click it, or press Enter.'
        : canUnlock
          ? look.line.replace('Touch the wheel', 'Press the plate')
          : 'Checking this phone’s lock';

  return (
    <View
      testID={still ? undefined : 'lock.screen'}
      pointerEvents={open || still ? 'none' : 'auto'}
      onTouchStart={(e) => {
        if (!idle) return;
        tapHaptic();
        const { pageX, pageY } = e.nativeEvent;
        setTap((t) => ({ x: pageX, y: pageY, n: (t?.n ?? 0) + 1 }));
      }}
      style={{ ...fill, overflow: 'hidden' }}
    >
      {/* the door: everything in here rolls away together */}
      <Animated.View style={{ ...fill, ...(open ? { transform: [{ translateX: slide! }, { translateY: knock! }] } : {}) }}>
        <View style={{ ...fill, backgroundColor: wall }} />
        {p.modern && HAS_LOCK_FX ? <DoorSteel width={width} height={height} ink={ink} idle={idle} /> : null}
        {/* plates and rivets pressed into the steel, in the door's own ink */}
        <View pointerEvents="none" style={{ ...fill, opacity: 0.2 }}>
          <View style={{ position: 'absolute', left: 12, right: 12, top: L.railY + 34, bottom: insets.bottom + 14, borderRadius: 14, borderWidth: 1.5, borderColor: ink }} />
          <View style={{ position: 'absolute', left: 12, right: 12, top: L.wordsY - 64, height: 1.5, backgroundColor: ink }} />
          {[0.14, 0.3, 0.46, 0.62, 0.78, 0.94].map((f) => (
            <View key={f} style={{ position: 'absolute', left: 21, top: L.railY + 34 + (height - L.railY - 60) * f, width: 7, height: 7, borderRadius: 4, backgroundColor: ink }} />
          ))}
          {[0.14, 0.3, 0.46].map((f) => (
            <View key={f} style={{ position: 'absolute', right: 21, top: L.railY + 34 + (height - L.railY - 60) * f, width: 7, height: 7, borderRadius: 4, backgroundColor: ink }} />
          ))}
        </View>
        {p.modern && HAS_LOCK_FX && idle ? <DoorRipples width={width} height={height} tap={tap} color={look.seam} /> : null}
        {p.modern && HAS_LOCK_FX && open ? <AcceptWave width={width} height={height} cx={L.cx} cy={L.plateY} ms={OPEN_MS * OPEN.turnA} look={look} /> : null}

        {/* hangers and trolley wheels: the door hangs from the rail */}
        {L.wheels.map((x, i) => (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: x - L.wheelR, top: L.railY - L.wheelR + 2 }}>
            <View style={{ position: 'absolute', left: L.wheelR - 7, top: L.wheelR, width: 14, height: 40, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, backgroundColor: '#9A6E14' }} />
            <View style={{ position: 'absolute', left: L.wheelR - 3, top: L.wheelR + 28, width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFF3C4' }} />
            <Animated.View style={turn ? { transform: [{ rotate: turn }] } : undefined}>
              <Trolley r={L.wheelR} />
            </Animated.View>
          </View>
        ))}
        {open
          ? SPARKS.map((k, i) => {
              const from = SLIDE.go + 0.04 + k.late;
              const to = Math.min(0.99, from + 0.16);
              const range = [0, from, to, 1];
              return (
                <Animated.View
                  key={i}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: L.wheels[k.wheel]! + L.wheelR - 2,
                    top: L.railY + 2,
                    width: k.size,
                    height: k.size,
                    borderRadius: k.size,
                    backgroundColor: i % 3 ? '#FFE9A8' : '#FFFFFF',
                    opacity: open.interpolate({ inputRange: [0, from, from + 0.02, to, 1], outputRange: [0, 0, 1, 0, 0] }),
                    transform: [
                      { translateX: open.interpolate({ inputRange: range, outputRange: [0, 0, k.far, k.far] }) },
                      { translateY: open.interpolate({ inputRange: range, outputRange: [0, 0, k.fall, k.fall], easing: Easing.in(Easing.quad) }) },
                    ],
                  }}
                />
              );
            })
          : null}

        {/* the drums: the time while locked, OPEN once the fingerprint matches */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.drumsY - 30, alignItems: 'center', ...(wordsOut ? { opacity: wordsOut } : { opacity: wordsFade }) }}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: sub }}>{greeting}</Text>
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', left: L.cx - drumsW / 2, top: L.drumsY, width: drumsW, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Drum w={L.cell} h={L.cellH} face={faces[0]} letter={WORD[0]!} index={0} intro={intro} open={open} />
          <Drum w={L.cell} h={L.cellH} face={faces[1]} letter={WORD[1]!} index={1} intro={intro} open={open} />
          <Animated.View style={{ width: 4, gap: 12, alignItems: 'center', opacity: wordsOut ?? blink }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink }} />
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink }} />
          </Animated.View>
          <Drum w={L.cell} h={L.cellH} face={faces[2]} letter={WORD[2]!} index={2} intro={intro} open={open} />
          <Drum w={L.cell} h={L.cellH} face={faces[3]} letter={WORD[3]!} index={3} intro={intro} open={open} />
        </View>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.drumsY + L.cellH + 16, alignItems: 'center', ...(wordsOut ? { opacity: wordsOut } : { opacity: wordsFade }) }}>
          <Text testID="lock.clock" style={{ fontSize: 13, fontWeight: '600', letterSpacing: 0.3, color: sub }}>
            {clock ? `${clock.time} ${clock.half}, ${clock.date}` : ' '}
          </Text>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: L.wordsY - 30,
            height: 60,
            alignItems: 'center',
            justifyContent: 'center',
            gap: L.small ? 3 : 6,
            ...(wordsOut ? { opacity: wordsOut } : { opacity: wordsFade, transform: [{ translateY: wordsIn }, { translateX: shakeX }] }),
          }}
        >
          <Text style={{ fontSize: L.small ? 22 : 25, fontWeight: '800', letterSpacing: -0.5, color: ink }}>Tijori is locked</Text>
          <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 19, color: failed ? (p.modern ? p.heroBar : p.neg) : sub, textAlign: 'center', paddingHorizontal: 28 }}>
            {line}
          </Text>
        </Animated.View>

        {/* three bolts into the frame on the right, and the bar that ties them to the plate */}
        <View pointerEvents="none" style={{ position: 'absolute', left: L.cx, right: boltLen - 8, top: L.plateY - 2, height: 4, borderRadius: 2, backgroundColor: ink, opacity: 0.22 }} />
        <View pointerEvents="none" style={{ position: 'absolute', right: boltLen - 10, top: bolts[0]!, width: 4, height: bolts[2]! - bolts[0]!, borderRadius: 2, backgroundColor: ink, opacity: 0.22 }} />
        {bolts.map((y, i) => {
          const from = SLIDE.bolts + i * 0.02;
          const pull = open?.interpolate({ inputRange: [0, from, SLIDE.stops[3], 1], outputRange: [0, 0, -(boltLen * 0.42), -(boltLen * 0.42)], easing: Easing.in(Easing.quad) });
          const home = intro.interpolate({ inputRange: [0, 0.5 + i * 0.08, Math.min(0.99, 0.66 + i * 0.08), 1], outputRange: [-(boltLen * 0.42), -(boltLen * 0.42), 0, 0], easing: Easing.out(Easing.cubic) });
          return (
            <Animated.View key={i} pointerEvents="none" style={{ position: 'absolute', right: -6, top: y - 9, transform: [{ translateX: pull ?? home }] }}>
              <Bolt length={boltLen} thick={18} />
            </Animated.View>
          );
        })}

        {/* the pull handle on the left: the side the door goes */}
        <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(30, L.cx - L.plate / 2 - Math.min(96, width * 0.2)), top: L.plateY - L.plate * 0.62 }}>
          <Svg width={16} height={L.plate * 1.24} viewBox={`0 0 16 ${L.plate * 1.24}`}>
            <Defs>
              <Brass id="slideHandle" across />
            </Defs>
            <Rect x={2} y={3} width={12} height={L.plate * 1.24 - 4} rx={6} fill="#000000" fillOpacity={0.25} />
            <Rect x={0} y={0} width={12} height={L.plate * 1.24 - 4} rx={6} fill="url(#slideHandle)" />
            <Rect x={0} y={0} width={12} height={L.plate * 1.24 - 4} rx={6} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={1} />
            <Rect x={-1} y={10} width={14} height={7} rx={2} fill="#9A6E14" />
            <Rect x={-1} y={L.plate * 1.24 - 21} width={14} height={7} rx={2} fill="#9A6E14" />
          </Svg>
        </View>

        {/* the plate is the button */}
        <View pointerEvents="none" style={{ position: 'absolute', left: L.cx - L.plate / 2, top: L.plateY - L.plate / 2, width: L.plate, height: L.plate }}>
          {idle && canUnlock && !scanning ? [0.05, 0.4].map((f) => <Animated.View key={f} style={{ ...fill, borderRadius: L.plate / 2, borderWidth: 1.5, borderColor: look.seam, ...ring(f) }} />) : null}
          {scanning && idle ? (
            <Animated.View style={{ position: 'absolute', left: -10, top: -10, transform: [{ rotate: scanTurn }] }}>
              <Svg width={L.plate + 20} height={L.plate + 20} viewBox="0 0 100 100">
                <Circle cx={50} cy={50} r={48} fill="none" stroke={look.seam} strokeWidth={2.4} strokeLinecap="round" strokeDasharray="60 242" />
              </Svg>
            </Animated.View>
          ) : null}
          <Animated.View style={{ transform: [{ scale: press }, { translateX: Animated.multiply(shakeX, 0.5) }] }}>
            <Plate size={L.plate} />
            <View style={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View style={{ position: 'absolute', opacity: lamp ? lamp.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }}>
                <Svg width={L.plate * 0.4} height={L.plate * 0.4} viewBox="0 0 24 24" fill="none" stroke="#4A3206" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                  <Path d={ICONS.fingerprint} />
                </Svg>
              </Animated.View>
              {lamp ? (
                <Animated.View style={{ position: 'absolute', opacity: lamp, transform: [{ scale: lamp.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
                  <Svg width={L.plate * 0.4} height={L.plate * 0.4} viewBox="0 0 24 24" fill="none" stroke="#1F6B3A" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
                    <Path d={ICONS.check} />
                  </Svg>
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
          {/* the lamp over the plate: red while locked, green once the fingerprint matches */}
          <View style={{ position: 'absolute', left: L.plate / 2 - 5, top: -22, width: 10, height: 10, borderRadius: 5, backgroundColor: '#3A1512', borderWidth: 1, borderColor: '#00000055' }}>
            <Animated.View style={{ ...fill, borderRadius: 5, backgroundColor: failed ? '#FF4A3D' : '#E0483C', opacity: lamp ? 0 : scanning ? blink : 0.9 }} />
            {lamp ? <Animated.View style={{ ...fill, borderRadius: 5, backgroundColor: '#3DDC84', opacity: lamp }} /> : null}
          </View>
        </View>
        {canUnlock && idle && !still ? (
          <Pressable
            testID="lock.unlock"
            onPress={onUnlock}
            onPressIn={() => Animated.spring(press, { toValue: 0.94, useNativeDriver: native, speed: 40, bounciness: 0 }).start()}
            onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: native, speed: 16, bounciness: 12 }).start()}
            accessibilityRole="button"
            accessibilityLabel={click ? 'Open Tijori' : 'Unlock with fingerprint'}
            style={{ position: 'absolute', left: L.cx - L.plate / 2, top: L.plateY - L.plate / 2, width: L.plate, height: L.plate, borderRadius: L.plate / 2 }}
          />
        ) : null}

        {/* the maker's plate at the foot of the door */}
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + (L.small ? 22 : 34), alignItems: 'center', opacity: 0.5 }}>
          <View style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 4, borderWidth: 1, borderColor: ink }}>
            <Text style={{ fontSize: 9.5, fontWeight: '700', letterSpacing: 1.8, color: ink }}>TIJORI STRONGROOM No. 2</Text>
          </View>
        </View>

        <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: p.neg, opacity: redFlash }} />
        {/* the door has thickness: its edge, a line of light down it, and the shadow it throws on what is behind */}
        {open ? (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', left: width, top: 0, bottom: 0, width: 14, backgroundColor: mix(wall, '#000000', 0.45) }} />
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: width - 1, top: 0, bottom: 0, width: 3, backgroundColor: look.seam, opacity: seam! }} />
            <Svg pointerEvents="none" width={70} height={height} style={{ position: 'absolute', left: width + 14, top: 0 }}>
              <Defs>
                <LinearGradient id="slideShadow" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#000000" stopOpacity={0.42} />
                  <Stop offset="1" stopColor="#000000" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width={70} height={height} fill="url(#slideShadow)" />
            </Svg>
          </>
        ) : null}
      </Animated.View>

      {/* the rail and its buffers belong to the wall: they stay while the door rolls, then go */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.railY, height: 20, ...(railOut ? { opacity: railOut } : {}) }}>
        <Svg width={width} height={20}>
          <Defs>
            <LinearGradient id="slideRail" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#E9EAE6" />
              <Stop offset="0.4" stopColor="#8D908D" />
              <Stop offset="1" stopColor="#3D4040" />
            </LinearGradient>
          </Defs>
          <Rect y={L.wheelR + 1} width={width} height={5} fill="url(#slideRail)" />
          <Rect y={L.wheelR + 6} width={width} height={2} fill="#000000" fillOpacity={0.25} />
        </Svg>
      </Animated.View>
    </View>
  );
}
