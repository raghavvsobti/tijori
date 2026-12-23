import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Text } from './text';
import { AcceptWave, DoorRipples, DoorSteel, HAS_LOCK_FX } from './lock-fx';
import { Screw } from './lock-bits';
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
const NATIVE = Platform.OS !== 'web';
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
  const wheelR = 16;
  const railY = top + (small ? 14 : 20);
  const cell = Math.max(40, Math.min(62, (col - 76 - 3 * 6 - 18 - 24) / 4));
  const cellH = Math.round(cell * 1.36);
  const drumsY = railY + (small ? 82 : Math.max(104, height * 0.16));
  const kick = small ? 40 : 48;
  const kickY = height - bottom - kick - 12;
  const bayY = railY + 40;
  const bayH = drumsY + cellH + 50 - bayY;
  const plate = Math.max(116, Math.min(156, Math.min(width, height) * 0.36));
  const plateY = Math.min(kickY - plate * 0.62 - 34, bayY + bayH + (small ? 176 : Math.max(230, height * 0.3)));
  const wordsY = (bayY + bayH + 10 + plateY - plate * 0.62) / 2;
  const reach = Math.min(width * 0.3, 250);
  return { small, cx, railY, cell, cellH, drumsY, plate, plateY, wordsY, kick, kickY, bayY, bayH, wheels: [cx - reach, cx + reach], wheelR, travel: width + 130 };
}

/** One number drum behind its little window. The strip inside rolls up: first to the time, then to its letter. */
function Drum({ w, h, face, letter, index, intro, open }: { w: number; h: number; face: string; letter: string; index: number; intro: Animated.Value; open?: Animated.Value | undefined }) {
  const stop = SLIDE.stops[index]!;
  const a = 0.08 + index * 0.1;
  const inY = intro.interpolate({ inputRange: [0, a, Math.min(0.98, a + 0.5), 1], outputRange: [0, 0, -BEFORE * h, -BEFORE * h], easing: Easing.out(Easing.cubic) });
  // a touch past the letter, then back: the drum has weight
  const outY = open?.interpolate({ inputRange: [0, SLIDE.spin, stop - 0.012, stop + 0.02, 1], outputRange: [0, 0, -(AFTER + 1.1) * h, -(AFTER + 1) * h, -(AFTER + 1) * h], easing: Easing.out(Easing.quad) });
  const glow = open?.interpolate({ inputRange: [0, stop - 0.01, stop + 0.015, stop + 0.07, 1], outputRange: [0, 0, 1, 0.35, 0.35] });
  // while it spins the numbers smear
  const blur = open?.interpolate({ inputRange: [0, SLIDE.spin, SLIDE.spin + 0.03, Math.max(SLIDE.spin + 0.04, stop - 0.07), stop - 0.01, 1], outputRange: [0, 0, 1, 1, 0, 0] });
  // when the minute changes, the old number rolls up and the new one follows it in
  const [was, setWas] = useState(face);
  const shown = useRef(face);
  const flip = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (shown.current === face) return;
    setWas(shown.current);
    shown.current = face;
    flip.setValue(0);
    Animated.timing(flip, { toValue: 1, duration: 560, easing: Easing.out(Easing.back(1.6)), useNativeDriver: NATIVE }).start();
  }, [face, flip]);
  const size = Math.round(h * 0.6);
  const digit = (c: string, gold = false) => (
    <View style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size, lineHeight: size * 1.12, fontWeight: '600', letterSpacing: -0.5, color: gold ? '#F6DC8A' : '#F1ECDD', fontVariant: ['tabular-nums'] }}>{c}</Text>
    </View>
  );
  return (
    <View style={{ width: w, height: h, borderRadius: 5, overflow: 'hidden', backgroundColor: FACE }}>
      <Animated.View style={{ transform: [{ translateY: outY ? Animated.add(inY, outY) : inY }] }}>
        {Array.from({ length: BEFORE }, (_, n) => (
          <View key={`b${n}`}>{digit(roll(index, n))}</View>
        ))}
        <View style={{ height: h, overflow: 'hidden' }}>
          <Animated.View style={{ transform: [{ translateY: flip.interpolate({ inputRange: [0, 1], outputRange: [0, -h] }) }] }}>
            {digit(was)}
            {digit(face)}
          </Animated.View>
        </View>
        {Array.from({ length: AFTER }, (_, n) => (
          <View key={`a${n}`}>{digit(roll(index + 4, n))}</View>
        ))}
        {digit(letter, true)}
      </Animated.View>
      {/* the drum is round: dark at the top and the foot of the window, with a hairline where the two halves meet */}
      <Svg width={w} height={h} style={{ position: 'absolute' }} pointerEvents="none">
        <Defs>
          <LinearGradient id={`slideCurve${index}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.85} />
            <Stop offset="0.3" stopColor="#000000" stopOpacity={0} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.05} />
            <Stop offset="0.7" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.85} />
          </LinearGradient>
          <LinearGradient id={`slideBlur${index}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.9} />
            <Stop offset="0.5" stopColor="#F1ECDD" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect width={w} height={h} fill={`url(#slideCurve${index})`} />
        <Rect y={h / 2 - 0.5} width={w} height={1} fill="#000000" fillOpacity={0.55} />
      </Svg>
      {blur ? (
        <Animated.View pointerEvents="none" style={{ ...fill, opacity: blur }}>
          <Svg width={w} height={h}>
            <Rect width={w} height={h} fill={`url(#slideBlur${index})`} />
          </Svg>
        </Animated.View>
      ) : null}
      {glow ? <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: '#F6DC8A', opacity: Animated.multiply(glow, 0.3) }} /> : null}
    </View>
  );
}

/** The brass case the four drums sit in, under one pane of glass. */
function DrumCase({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} style={{ position: 'absolute' }}>
      <Defs>
        <Brass id="slideCase" />
        <LinearGradient id="slideCaseIn" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000000" />
          <Stop offset="1" stopColor="#1B1C1F" />
        </LinearGradient>
      </Defs>
      <Rect x={1} y={3} width={w - 2} height={h - 2} rx={16} fill="#000000" fillOpacity={0.35} />
      <Rect width={w} height={h - 2} rx={16} fill="url(#slideCase)" />
      <Rect x={0.5} y={0.5} width={w - 1} height={h - 3} rx={15.5} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={1} />
      <Rect x={3} y={3} width={w - 6} height={h - 8} rx={13} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1} />
      <Rect x={8} y={8} width={w - 16} height={h - 18} rx={9} fill="url(#slideCaseIn)" />
      <Rect x={8} y={8} width={w - 16} height={h - 18} rx={9} fill="none" stroke="#5A3F08" strokeOpacity={0.8} strokeWidth={1} />
      {/* a screw in each corner of the case */}
      <Screw cx={7.2} cy={7.2} r={1.7} turn={40} />
      <Screw cx={w - 7.2} cy={7.2} r={1.7} turn={-25} />
      <Screw cx={7.2} cy={h - 9.2} r={1.7} turn={80} />
      <Screw cx={w - 7.2} cy={h - 9.2} r={1.7} turn={10} />
      {/* two small pointers mark the line the numbers are read on */}
      <Path d={`M8.9 ${h / 2 - 4}L11.7 ${h / 2 - 1}L8.9 ${h / 2 + 2}Z`} fill="#E2BC5A" />
      <Path d={`M${w - 8.9} ${h / 2 - 4}L${w - 11.7} ${h / 2 - 1}L${w - 8.9} ${h / 2 + 2}Z`} fill="#E2BC5A" />
    </Svg>
  );
}

/** One pane of glass over the drums: a slant of light across it. */
function Glass({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: 8, top: 8 }} pointerEvents="none">
      <Path d={`M0 0H${w * 0.46}L${w * 0.2} ${h}H0Z`} fill="#FFFFFF" fillOpacity={0.055} />
      <Path d={`M${w * 0.52} 0H${w * 0.6}L${w * 0.34} ${h}H${w * 0.26}Z`} fill="#FFFFFF" fillOpacity={0.035} />
    </Svg>
  );
}

/** A trolley wheel that carries the door along the rail. */
function Trolley({ r }: { r: number }) {
  return (
    <Svg width={r * 2} height={r * 2} viewBox="0 0 100 100">
      <Defs>
        <Brass id="slideWheel" />
      </Defs>
      <Circle cx={50} cy={50} r={49} fill="url(#slideWheel)" />
      <Circle cx={50} cy={50} r={49} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={2} />
      <Circle cx={50} cy={50} r={40} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1.5} />
      <Circle cx={50} cy={50} r={33} fill="#1E2022" />
      {/* five spokes, so the rolling shows */}
      {[0, 72, 144, 216, 288].map((a) => (
        <Path key={a} d="M50 50V19" stroke="#D9A93A" strokeWidth={8} strokeLinecap="round" transform={`rotate(${a} 50 50)`} />
      ))}
      <Circle cx={50} cy={50} r={13} fill="url(#slideWheel)" />
      <Circle cx={50} cy={50} r={13} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={1.5} />
      <Circle cx={50} cy={50} r={4} fill="#5A3F08" />
      <Circle cx={48.6} cy={48.4} r={1.4} fill="#FFFFFF" fillOpacity={0.5} />
      {/* the groove the rail runs in */}
      <Circle cx={50} cy={50} r={44.5} fill="none" stroke="#5A3F08" strokeOpacity={0.35} strokeWidth={1.4} />
    </Svg>
  );
}

/** The strap that hangs the door from a wheel: brass, two screws. */
function Hanger({ r }: { r: number }) {
  const w = r * 1.5;
  const h = r * 3.4;
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: r - w / 2, top: r - 4 }}>
      <Defs>
        <Brass id="slideHanger" across />
      </Defs>
      <Path d={`M${w * 0.28} 0H${w * 0.72}L${w} ${h * 0.5}V${h - 6}Q${w} ${h} ${w - 6} ${h}H6Q0 ${h} 0 ${h - 6}V${h * 0.5}Z`} fill="#000000" fillOpacity={0.3} transform="translate(1 2)" />
      <Path d={`M${w * 0.28} 0H${w * 0.72}L${w} ${h * 0.5}V${h - 6}Q${w} ${h} ${w - 6} ${h}H6Q0 ${h} 0 ${h - 6}V${h * 0.5}Z`} fill="url(#slideHanger)" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={1} />
      <Path d={`M${w * 0.5} ${h * 0.12}V${h - 5}`} stroke="#FFFFFF" strokeOpacity={0.25} strokeWidth={0.8} strokeLinecap="round" transform={`translate(${-w * 0.3} 0)`} />
      <Screw cx={w / 2} cy={h * 0.62} r={2.7} turn={35} />
      <Screw cx={w / 2} cy={h * 0.84} r={2.7} turn={-60} />
    </Svg>
  );
}

/** The plate the thumb goes on: a knurled brass bezel round a dished, machined face with the fingerprint cut into it. */
function Plate({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="slidePlate" />
        <RadialGradient id="slideDish" cx="42%" cy="36%" r="70%">
          <Stop offset="0" stopColor="#FFF6D2" />
          <Stop offset="0.45" stopColor="#E7C35E" />
          <Stop offset="1" stopColor="#A27616" />
        </RadialGradient>
        <RadialGradient id="slideDrop" cx="50%" cy="50%" r="50%">
          <Stop offset="0.78" stopColor="#000000" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={53} r={50} fill="url(#slideDrop)" />
      <Circle cx={50} cy={50} r={45} fill="url(#slidePlate)" />
      <Circle cx={50} cy={50} r={45} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={0.8} />
      {/* knurling round the rim */}
      <Circle cx={50} cy={50} r={42.2} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={3.4} strokeDasharray="0.9 1.3" />
      {/* four marks cut in the rim, so its turn shows when it throws the bolts. The top one is filled bright */}
      {[90, 180, 270].map((a) => (
        <Path key={a} d="M50 5.9V9.9" stroke="#3A2804" strokeOpacity={0.8} strokeWidth={1.5} strokeLinecap="round" transform={`rotate(${a} 50 50)`} />
      ))}
      <Path d="M50 5.9V9.9" stroke="#3A2804" strokeWidth={2.4} strokeLinecap="round" />
      <Path d="M50 6.2V9.6" stroke="#FFF6D2" strokeWidth={1.2} strokeLinecap="round" />
      <Circle cx={50} cy={50} r={39.6} fill="none" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={0.6} />
      <Circle cx={50} cy={50} r={38} fill="#17181A" />
      <Circle cx={50} cy={50} r={35.6} fill="url(#slideDish)" />
      <Circle cx={50} cy={50} r={35.6} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.8} />
      {/* turned on a lathe: fine rings in the face */}
      {[31.5, 27.5, 23.5].map((r) => (
        <Circle key={r} cx={50} cy={50} r={r} fill="none" stroke="#6B4A0C" strokeOpacity={0.16} strokeWidth={0.5} />
      ))}
      <Path d="M24 38A29 29 0 0 1 60 22.5" fill="none" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={2.6} strokeLinecap="round" />
    </Svg>
  );
}

/** A locking bolt: a polished steel bar that slides through its brass block into the frame on the right. */
function Bolt({ length, thick }: { length: number; thick: number }) {
  return (
    <Svg width={length} height={thick} viewBox={`0 0 ${length} ${thick}`}>
      <Defs>
        <LinearGradient id="slideBolt" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8E9190" />
          <Stop offset="0.22" stopColor="#FDFDFB" />
          <Stop offset="0.55" stopColor="#B9BCB8" />
          <Stop offset="1" stopColor="#4E5150" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={length} height={thick} rx={thick * 0.3} fill="url(#slideBolt)" />
      <Rect x={0.5} y={0.5} width={length - 1} height={thick - 1} rx={thick * 0.3} fill="none" stroke="#000000" strokeOpacity={0.35} strokeWidth={1} />
      {/* turned grooves near the end that takes the tie bar */}
      {[7, 10].map((gx) => (
        <Rect key={gx} x={gx} y={1.5} width={0.9} height={thick - 3} fill="#000000" fillOpacity={0.28} />
      ))}
    </Svg>
  );
}

/** The block a bolt runs through, screwed to the door. */
function Block({ size }: { size: number }) {
  return (
    <Svg width={size} height={size + 3}>
      <Defs>
        <Brass id="slideBlock" />
      </Defs>
      <Rect x={1} y={3} width={size - 1} height={size} rx={5} fill="#000000" fillOpacity={0.35} />
      <Rect width={size} height={size} rx={5} fill="url(#slideBlock)" />
      <Rect x={0.5} y={0.5} width={size - 1} height={size - 1} rx={4.5} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={1} />
      <Rect x={2} y={2} width={size - 4} height={size - 4} rx={3.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
      <Screw cx={size / 2} cy={5.5} r={1.9} turn={30} />
      <Screw cx={size / 2} cy={size - 5.5} r={1.9} turn={-55} />
    </Svg>
  );
}

/**
 * The door's own surface, drawn once: light falling from the top left, a sunk bay for the drums, a raised field below,
 * rivets, a brass strike plate down the bolt side and a brass kick plate along the foot.
 */
function Slab({ width, height, wall, L }: { width: number; height: number; wall: string; L: ReturnType<typeof slideLayout> }) {
  const x = 12;
  const w = width - 24;
  const low = L.bayY + L.bayH + 10;
  const lowH = L.kickY - 10 - low;
  const rivets: [number, number][] = [];
  for (const yy of [L.bayY + 12, L.bayY + L.bayH - 12, low + 12, low + lowH / 2, low + lowH - 12]) rivets.push([x + 11, yy], [x + w - 11, yy]);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
      <Defs>
        <LinearGradient id="slideLit" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
          <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.34} />
        </LinearGradient>
        <LinearGradient id="slideSunk" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.42} />
          <Stop offset="0.22" stopColor="#000000" stopOpacity={0.2} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.14} />
        </LinearGradient>
        <LinearGradient id="slideField" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.07} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="slideKick" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFF3C4" />
          <Stop offset="0.18" stopColor="#E2BC5A" />
          <Stop offset="0.7" stopColor="#C9982F" />
          <Stop offset="1" stopColor="#8A6212" />
        </LinearGradient>
        <LinearGradient id="slideStrike" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#8A6212" />
          <Stop offset="0.35" stopColor="#F6DC8A" />
          <Stop offset="1" stopColor="#B88A22" />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} fill={wall} />
      <Rect width={width} height={height} fill="url(#slideLit)" />
      {/* the bay the drums sit in is pressed into the door */}
      <Rect x={x} y={L.bayY} width={w} height={L.bayH} rx={16} fill="url(#slideSunk)" />
      <Rect x={x} y={L.bayY} width={w} height={L.bayH} rx={16} fill="none" stroke="#000000" strokeOpacity={0.4} strokeWidth={1.5} />
      <Rect x={x - 1} y={L.bayY + 1} width={w + 2} height={L.bayH + 1} rx={17} fill="none" stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={1} />
      {/* the field below stands proud */}
      <Rect x={x} y={low} width={w} height={lowH} rx={16} fill="url(#slideField)" />
      <Rect x={x + 1} y={low + 1.5} width={w - 2} height={lowH - 2} rx={15} fill="none" stroke="#000000" strokeOpacity={0.3} strokeWidth={1.5} />
      <Rect x={x} y={low} width={w} height={lowH} rx={16} fill="none" stroke="#FFFFFF" strokeOpacity={0.2} strokeWidth={1} />
      {rivets.map(([rx, ry], i) => (
        <G key={i}>
          <Circle cx={rx + 0.6} cy={ry + 1.2} r={4} fill="#000000" fillOpacity={0.35} />
          <Circle cx={rx} cy={ry} r={3.6} fill={wall} />
          <Circle cx={rx} cy={ry} r={3.6} fill="#FFFFFF" fillOpacity={0.2} />
          <Circle cx={rx - 1} cy={ry - 1.1} r={1.3} fill="#FFFFFF" fillOpacity={0.5} />
        </G>
      ))}
      {/* strike plate: where the bolts pass into the frame */}
      <Rect x={width - 9} y={L.plateY - L.plate * 0.62 - 26} width={9} height={L.plate * 1.24 + 52} fill="url(#slideStrike)" />
      <Rect x={width - 9.5} y={L.plateY - L.plate * 0.62 - 26} width={1} height={L.plate * 1.24 + 52} fill="#000000" fillOpacity={0.4} />
      {/* the holes the bolts shoot into, and the screws that hold the plate */}
      {[-0.62, 0, 0.62].map((f) => (
        <G key={f}>
          <Rect x={width - 8.5} y={L.plateY + f * L.plate - 10.5} width={8.5} height={21} rx={2} fill="#1A1206" fillOpacity={0.6} />
          <Rect x={width - 8.5} y={L.plateY + f * L.plate + 10.5} width={8.5} height={0.9} fill="#FFFFFF" fillOpacity={0.4} />
        </G>
      ))}
      <Screw cx={width - 4.5} cy={L.plateY - L.plate * 0.62 - 18} r={2.1} turn={50} />
      <Screw cx={width - 4.5} cy={L.plateY - L.plate * 0.31} r={2.1} turn={-10} />
      <Screw cx={width - 4.5} cy={L.plateY + L.plate * 0.31} r={2.1} turn={25} />
      <Screw cx={width - 4.5} cy={L.plateY + L.plate * 0.62 + 18} r={2.1} turn={-70} />
      {/* kick plate */}
      <Rect x={x} y={L.kickY + 2} width={w} height={L.kick} rx={8} fill="#000000" fillOpacity={0.35} />
      <Rect x={x} y={L.kickY} width={w} height={L.kick} rx={8} fill="url(#slideKick)" />
      <Rect x={x + 0.5} y={L.kickY + 0.5} width={w - 1} height={L.kick - 1} rx={7.5} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={1} />
      <Rect x={x + 3} y={L.kickY + 3} width={w - 6} height={L.kick - 6} rx={5.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.3} strokeWidth={0.8} />
      {/* a fine line cut inside the kick plate's edge, and a slotted screw at each end */}
      <Rect x={x + 6} y={L.kickY + 6} width={w - 12} height={L.kick - 12} rx={3.5} fill="none" stroke="#5A3F08" strokeOpacity={0.3} strokeWidth={0.6} />
      <Screw cx={x + 14} cy={L.kickY + L.kick / 2} r={2.9} turn={20} />
      <Screw cx={x + w - 14} cy={L.kickY + L.kick / 2} r={2.9} turn={-40} />
    </Svg>
  );
}

// Sparks off the trolley wheels as the door rolls: a fixed scatter, the same every time.
const SPARKS = Array.from({ length: 22 }, (_, i) => ({ wheel: i % 2, late: ((i * 17) % 26) / 100, far: 30 + ((i * 29) % 60), fall: 6 + ((i * 13) % 34), size: 2 + (i % 3) }));
// Gold dust hanging in the light behind the door, the puffs as the seal breaks, and the ring of pips round the plate.
const MOTES = Array.from({ length: 20 }, (_, i) => ({ x: ((i * 53 + 11) % 100) / 100, y: ((i * 37 + 7) % 100) / 100, rise: 26 + ((i * 19) % 48), drift: 8 + ((i * 23) % 30), size: 2 + (i % 4) }));
const PUFFS = Array.from({ length: 9 }, (_, i) => ({ y: (i - 4) / 4, far: 26 + ((i * 31) % 46), size: 16 + ((i * 7) % 18), late: ((i * 5) % 4) / 100 }));
const PIPS = 24;
/** Letters cut into brass: the lower edge of each cut catches the light. */
const CUT = { textShadowColor: 'rgba(255,246,210,0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 } as const;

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
  const glint = useRef(new Animated.Value(0)).current;
  const [tap, setTap] = useState<{ x: number; y: number; n: number } | null>(null);
  useEffect(() => {
    if (!idle) return;
    let loop: Animated.CompositeAnimation | null = null;
    let loop2: Animated.CompositeAnimation | null = null;
    let alive = true;
    const run = (reduce: boolean) => {
      if (!alive) return;
      if (reduce) return intro.setValue(1);
      intro.setValue(0);
      Animated.timing(intro, { toValue: 1, duration: 1300, easing: Easing.linear, useNativeDriver: native }).start();
      loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: native }));
      loop.start();
      loop2 = Animated.loop(Animated.timing(glint, { toValue: 1, duration: 7000, easing: Easing.linear, useNativeDriver: native }));
      loop2.start();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(run, () => run(false));
    return () => {
      alive = false;
      loop?.stop();
      loop2?.stop();
    };
  }, [idle, intro, pulse, glint, native]);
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
  const railOut = open?.interpolate({ inputRange: [0, 0.975, 1], outputRange: [1, 1, 0] });
  const seam = open?.interpolate({ inputRange: [0, SLIDE.bolts, SLIDE.go, 1], outputRange: [0, 0, 1, 1] });
  const lamp = open?.interpolate({ inputRange: [0, 0.03, 1], outputRange: [0, 1, 1] });
  const done = SLIDE.stops[3];
  const amber = open?.interpolate({ inputRange: [0, 0.03, done - 0.01, done + 0.01, 1], outputRange: [0, 1, 1, 0, 0] });
  const green = open?.interpolate({ inputRange: [0, done - 0.01, done + 0.01, 1], outputRange: [0, 0, 1, 1] });
  const ping = open?.interpolate({ inputRange: [0, done, done + 0.14, 1], outputRange: [0, 0, 1, 1], easing: Easing.out(Easing.quad) });
  // the bolts come out in two pulls, the rod and the tie bar with them
  const throwBy = -(Math.max(58, Math.min(96, width * 0.17)) * 0.4);
  const thrown = open?.interpolate({ inputRange: [0, SLIDE.bolts, SLIDE.bolts + 0.035, done - 0.035, done, 1], outputRange: [0, 0, throwBy * 0.4, throwBy * 0.4, throwBy, throwBy] });
  const shot = intro.interpolate({ inputRange: [0, 0.5, 0.68, 0.74, 1], outputRange: [throwBy, throwBy, 3, 0, 0], easing: Easing.out(Easing.cubic) });
  // the plate's rim turns as it throws them
  const rim = open?.interpolate({ inputRange: [0, SLIDE.bolts - 0.02, done, 1], outputRange: ['0deg', '0deg', '-80deg', '-80deg'], easing: Easing.inOut(Easing.quad) });
  // each drum that lands kicks the case, and the case swells once the word is whole
  const st = SLIDE.stops;
  const kick = open?.interpolate({
    inputRange: [0, ...st.flatMap((t) => [t - 0.006, t + 0.008, t + 0.03]), 1],
    outputRange: [0, ...st.flatMap((_, i) => [0, i === 3 ? 4 : 2.5, 0]), 0],
  });
  const swell = open?.interpolate({ inputRange: [0, done - 0.005, done + 0.03, done + 0.09, 1], outputRange: [1, 1, 1.05, 1, 1] });
  const lit = open?.interpolate({ inputRange: [0, done - 0.01, done + 0.03, 1], outputRange: [0, 0, 1, 0.75] });
  const hello = open?.interpolate({ inputRange: [0, 0.1, 0.2, 1], outputRange: [0, 0, 1, 1] });
  const helloY = open?.interpolate({ inputRange: [0, 0.1, 0.2, 1], outputRange: [10, 10, 0, 0], easing: Easing.out(Easing.cubic) });
  const flash = open?.interpolate({ inputRange: [0, done - 0.01, done + 0.012, done + 0.1, 1], outputRange: [0, 0, 1, 0.35, 0.35] });
  // what the door uncovers: warm light out of the strongroom, thinning as it clears
  const wash = open?.interpolate({ inputRange: [0, SLIDE.go, SLIDE.go + 0.1, SLIDE.land, 1], outputRange: [0, 0, 0.5, 0.22, 0] });
  const moteFade = open?.interpolate({ inputRange: [0, SLIDE.go, SLIDE.go + 0.03, SLIDE.land, 1], outputRange: [0, 0, 0.95, 0.8, 0] });
  const float = open?.interpolate({ inputRange: [0, SLIDE.go, 1], outputRange: [0, 0, 1] });
  const thud = open?.interpolate({ inputRange: [0, SLIDE.land - 0.005, SLIDE.land + 0.012, SLIDE.land + 0.035, SLIDE.land + 0.055, 1], outputRange: [0, 0, 3.5, -1.5, 0, 0] });
  const beat = pulse.interpolate({ inputRange: [0, 0.08, 0.2, 0.3, 0.42, 1], outputRange: [0.55, 1, 0.6, 0.95, 0.55, 0.55] });
  const sweep = (scanning ? scan : pulse).interpolate({ inputRange: [0, 0.5, 1], outputRange: [-1, 1, -1] });
  const orbit = glint.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counter = glint.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });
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
  const caseW = L.cell * 4 + 3 * 6 + 18 + 24;
  const caseH = L.cellH + 26;
  const boltLen = Math.max(58, Math.min(96, width * 0.17));
  const bolts = [L.plateY - L.plate * 0.62, L.plateY, L.plateY + L.plate * 0.62];
  const tieX = width - boltLen - 6;
  const pullX = Math.max(34, L.cx - L.plate / 2 - Math.min(104, width * 0.2));
  const pullH = L.plate * 1.24;
  const railBolts = Math.max(2, Math.round(width / 110));
  // a band of light crosses the door now and then while it stands locked
  const sheen = glint.interpolate({ inputRange: [0, 0.72, 1], outputRange: [-width * 0.7, -width * 0.7, width * 1.3], easing: Easing.inOut(Easing.quad) });
  const halo = pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.55, 1, 0.55] });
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
      {/* behind the door: only what it uncovers shows. Warm light, and gold dust hanging in it */}
      {open ? (
        <View pointerEvents="none" style={fill}>
          <Animated.View style={{ ...fill, backgroundColor: look.seam, opacity: wash! }} />
          {MOTES.map((m, i) => (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: m.x * width,
                top: m.y * height,
                width: m.size,
                height: m.size,
                borderRadius: m.size,
                backgroundColor: i % 4 ? '#E9C25A' : '#FFFFFF',
                opacity: moteFade!,
                transform: [{ translateY: float!.interpolate({ inputRange: [0, 1], outputRange: [0, -m.rise] }) }, { translateX: float!.interpolate({ inputRange: [0, 1], outputRange: [0, m.drift] }) }],
              }}
            />
          ))}
        </View>
      ) : null}
      {/* the door: everything in here rolls away together */}
      <Animated.View style={{ ...fill, ...(open ? { transform: [{ translateX: slide! }, { translateY: knock! }] } : {}) }}>
        <Slab width={width} height={height} wall={wall} L={L} />
        {p.modern && HAS_LOCK_FX ? <DoorSteel width={width} height={height} ink={ink} idle={idle} /> : null}
        {idle && !HAS_LOCK_FX ? (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -40, bottom: -40, left: 0, width: width * 0.34, backgroundColor: '#FFFFFF', opacity: 0.045, transform: [{ translateX: sheen }, { skewX: '-18deg' }] }} />
        ) : null}
        {p.modern && HAS_LOCK_FX && idle ? <DoorRipples width={width} height={height} tap={tap} color={look.seam} /> : null}
        {p.modern && HAS_LOCK_FX && open ? <AcceptWave width={width} height={height} cx={L.cx} cy={L.plateY} ms={OPEN_MS * OPEN.turnA} look={look} /> : null}

        {/* hangers and trolley wheels: the door hangs from the rail */}
        {L.wheels.map((x, i) => (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: x - L.wheelR, top: L.railY - L.wheelR + 2 }}>
            <Hanger r={L.wheelR} />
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
                    top: L.railY + 4,
                    width: k.size * 3,
                    height: 2,
                    borderRadius: 1,
                    backgroundColor: i % 3 ? '#FFE9A8' : '#FFFFFF',
                    opacity: open.interpolate({ inputRange: [0, from, from + 0.02, to, 1], outputRange: [0, 0, 1, 0, 0] }),
                    transform: [
                      { translateX: open.interpolate({ inputRange: range, outputRange: [0, 0, k.far, k.far] }) },
                      { translateY: open.interpolate({ inputRange: range, outputRange: [0, 0, k.fall, k.fall], easing: Easing.in(Easing.quad) }) },
                      { rotate: `${14 + (i % 5) * 6}deg` },
                    ],
                  }}
                />
              );
            })
          : null}

        {/* the drums in their case: the time while locked, OPEN once the fingerprint matches */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.drumsY - 36, alignItems: 'center', ...(wordsOut ? { opacity: wordsOut } : { opacity: wordsFade }) }}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase', color: sub }}>{greeting}</Text>
        </Animated.View>
        {lit ? (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: L.cx - caseW * 0.8, top: L.drumsY - 13 + caseH / 2 - caseH * 1.1, opacity: lit }}>
            <Svg width={caseW * 1.6} height={caseH * 2.2} viewBox="0 0 100 100" preserveAspectRatio="none">
              <Defs>
                <RadialGradient id="slideLitUp" cx="50%" cy="50%" r="50%">
                  <Stop offset="0.3" stopColor="#F6DC8A" stopOpacity={0.55} />
                  <Stop offset="1" stopColor="#F6DC8A" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={50} cy={50} r={50} fill="url(#slideLitUp)" />
            </Svg>
          </Animated.View>
        ) : null}
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', left: L.cx - caseW / 2, top: L.drumsY - 13, width: caseW, height: caseH, transform: open ? [{ translateY: kick! }, { scale: swell! }] : [{ translateX: Animated.multiply(shakeX, 0.6) }] }}
        >
          <DrumCase w={caseW} h={caseH} />
          <View style={{ position: 'absolute', left: 12, top: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Drum w={L.cell} h={L.cellH} face={faces[0]} letter={WORD[0]!} index={0} intro={intro} open={open} />
            <Drum w={L.cell} h={L.cellH} face={faces[1]} letter={WORD[1]!} index={1} intro={intro} open={open} />
            <Animated.View style={{ width: 6, gap: 12, alignItems: 'center', opacity: wordsOut ?? blink }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#E2BC5A' }} />
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#E2BC5A' }} />
            </Animated.View>
            <Drum w={L.cell} h={L.cellH} face={faces[2]} letter={WORD[2]!} index={2} intro={intro} open={open} />
            <Drum w={L.cell} h={L.cellH} face={faces[3]} letter={WORD[3]!} index={3} intro={intro} open={open} />
          </View>
          <Glass w={caseW - 16} h={caseH - 18} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.drumsY + L.cellH + 22, alignItems: 'center', ...(wordsOut ? { opacity: wordsOut } : { opacity: wordsFade }) }}>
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

        {hello ? (
          <Animated.View
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, right: 0, top: L.wordsY - 30, height: 60, alignItems: 'center', justifyContent: 'center', gap: L.small ? 3 : 6, opacity: hello, transform: [{ translateY: helloY! }] }}
          >
            <Text style={{ fontSize: L.small ? 22 : 25, fontWeight: '800', letterSpacing: -0.5, color: ink }}>Welcome back</Text>
            <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 19, color: sub }}>
              Opening your Tijori
            </Text>
          </Animated.View>
        ) : null}

        {/* the works: a steel rod from the plate to a brass tie bar, and three bolts through their blocks into the frame */}
        <Animated.View pointerEvents="none" style={{ ...fill, transform: [{ translateX: thrown ?? shot }] }}>
          <Svg width={width} height={height} style={{ position: 'absolute' }}>
            <Defs>
              <LinearGradient id="slideRod" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#7E8180" />
                <Stop offset="0.3" stopColor="#F4F4F0" />
                <Stop offset="1" stopColor="#4E5150" />
              </LinearGradient>
              <LinearGradient id="slideTie" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#8A6212" />
                <Stop offset="0.35" stopColor="#FFF0B8" />
                <Stop offset="1" stopColor="#9A6E14" />
              </LinearGradient>
            </Defs>
            <Rect x={L.cx} y={L.plateY - 1} width={tieX - L.cx} height={8} rx={4} fill="#000000" fillOpacity={0.3} />
            <Rect x={L.cx} y={L.plateY - 3.5} width={tieX - L.cx} height={7} rx={3.5} fill="url(#slideRod)" />
            <Rect x={tieX - 3} y={bolts[0]! - 8} width={10} height={bolts[2]! - bolts[0]! + 19} rx={5} fill="#000000" fillOpacity={0.3} />
            <Rect x={tieX - 5} y={bolts[0]! - 10} width={10} height={bolts[2]! - bolts[0]! + 20} rx={5} fill="url(#slideTie)" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={1} />
            {/* a pin through the tie bar at each bolt */}
            {bolts.map((by, i) => (
              <Screw key={i} cx={tieX} cy={by} r={2.8} turn={[35, -20, 65][i]!} steel />
            ))}
          </Svg>
        </Animated.View>
        {/* a brass gland the rod runs through, fixed to the door */}
        {tieX - (L.cx + L.plate / 2 + 34) > 12 ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: L.cx + L.plate / 2 + 23, top: L.plateY - 10 }}>
            <Svg width={12} height={22}>
              <Defs>
                <Brass id="slideGland" />
              </Defs>
              <Rect x={1.6} y={2.4} width={10} height={18} rx={2.5} fill="#000000" fillOpacity={0.35} />
              <Rect x={0.5} y={0.5} width={10} height={18} rx={2.5} fill="url(#slideGland)" stroke="#5A3F08" strokeOpacity={0.7} strokeWidth={0.8} />
              <Rect x={3.3} y={1.6} width={0.8} height={15.8} fill="#5A3F08" fillOpacity={0.4} />
              <Rect x={6.9} y={1.6} width={0.8} height={15.8} fill="#5A3F08" fillOpacity={0.4} />
              <Rect x={1.4} y={1.4} width={8.2} height={0.9} rx={0.45} fill="#FFFFFF" fillOpacity={0.55} />
            </Svg>
          </View>
        ) : null}
        {bolts.map((y, i) => (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: y - 15, height: 34 }}>
            <Animated.View style={{ position: 'absolute', right: -8, top: 7, transform: [{ translateX: thrown ?? shot }] }}>
              <Bolt length={boltLen + 4} thick={16} />
            </Animated.View>
            <View style={{ position: 'absolute', right: boltLen * 0.36, top: 0 }}>
              <Block size={30} />
            </View>
          </View>
        ))}
        {/* the seal breaks: a line of light down the bolt side, and the air comes out */}
        {open ? (
          <>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 4, backgroundColor: '#FFFFFF', opacity: flash! }} />
            {PUFFS.map((f, i) => {
              const from = done + f.late;
              const to = Math.min(0.99, from + 0.17);
              return (
                <Animated.View
                  key={i}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    right: -f.size / 2,
                    top: L.plateY + f.y * L.plate * 1.5 - f.size / 2,
                    width: f.size,
                    height: f.size,
                    opacity: open.interpolate({ inputRange: [0, from, from + 0.02, to, 1], outputRange: [0, 0, 0.55, 0, 0] }),
                    transform: [
                      { translateX: open.interpolate({ inputRange: [0, from, to, 1], outputRange: [0, 0, -f.far, -f.far], easing: Easing.out(Easing.quad) }) },
                      { scale: open.interpolate({ inputRange: [0, from, to, 1], outputRange: [0.5, 0.5, 2.6, 2.6] }) },
                    ],
                  }}
                >
                  <Svg width={f.size} height={f.size} viewBox="0 0 100 100">
                    <Defs>
                      <RadialGradient id="slidePuff" cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.5} />
                        <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                      </RadialGradient>
                    </Defs>
                    <Circle cx={50} cy={50} r={50} fill="url(#slidePuff)" />
                  </Svg>
                </Animated.View>
              );
            })}
          </>
        ) : null}

        {/* the pull on the left, sunk into the door: the side it goes */}
        <View pointerEvents="none" style={{ position: 'absolute', left: pullX - 9, top: L.plateY - pullH / 2 }}>
          <Svg width={30} height={pullH}>
            <Defs>
              <Brass id="slideHandle" across />
              <LinearGradient id="slidePocket" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.25} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={30} height={pullH} rx={15} fill="url(#slidePocket)" />
            <Rect x={0.5} y={0.5} width={29} height={pullH - 1} rx={14.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={1} />
            <Rect x={11} y={13} width={11} height={pullH - 24} rx={5.5} fill="#000000" fillOpacity={0.4} />
            <Rect x={9} y={11} width={11} height={pullH - 24} rx={5.5} fill="url(#slideHandle)" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={0.8} />
            {/* grooves for the fingers, and a collar near each end */}
            {[-3, -2, -1, 0, 1, 2, 3].map((k) => (
              <Rect key={k} x={9.6} y={pullH / 2 - 1.5 + k * 5} width={9.8} height={1} fill="#5A3F08" fillOpacity={0.32} />
            ))}
            {[22, pullH - 26].map((cy) => (
              <G key={cy}>
                <Rect x={9} y={cy} width={11} height={1.6} fill="#5A3F08" fillOpacity={0.55} />
                <Rect x={9} y={cy + 1.6} width={11} height={0.7} fill="#FFFFFF" fillOpacity={0.45} />
              </G>
            ))}
            <Screw cx={15} cy={5.6} r={1.9} turn={30} steel />
            <Screw cx={15} cy={pullH - 5.6} r={1.9} turn={-45} steel />
          </Svg>
        </View>

        {/* the plate is the button */}
        <View pointerEvents="none" style={{ position: 'absolute', left: L.cx - L.plate / 2, top: L.plateY - L.plate / 2, width: L.plate, height: L.plate }}>
          <Animated.View style={{ position: 'absolute', left: -L.plate * 0.3, top: -L.plate * 0.3, opacity: open ? 1 : halo }}>
            <Svg width={L.plate * 1.6} height={L.plate * 1.6} viewBox="0 0 100 100">
              <Defs>
                <RadialGradient id="slideHalo" cx="50%" cy="50%" r="50%">
                  <Stop offset="0.45" stopColor={`rgb(${look.halo})`} stopOpacity={0.4} />
                  <Stop offset="1" stopColor={`rgb(${look.halo})`} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={50} cy={50} r={50} fill="url(#slideHalo)" />
            </Svg>
          </Animated.View>
          {idle && canUnlock && !scanning ? [0.05, 0.4].map((f) => <Animated.View key={f} style={{ ...fill, borderRadius: L.plate / 2, borderWidth: 1.5, borderColor: look.seam, ...ring(f) }} />) : null}
          {scanning && idle ? (
            <Animated.View style={{ position: 'absolute', left: -10, top: -10, transform: [{ rotate: scanTurn }] }}>
              <Svg width={L.plate + 20} height={L.plate + 20} viewBox="0 0 100 100">
                <Circle cx={50} cy={50} r={48} fill="none" stroke={look.seam} strokeWidth={2.4} strokeLinecap="round" strokeDasharray="60 242" />
              </Svg>
            </Animated.View>
          ) : null}
          {/* a ring of pips: one light circles while it waits, and they fill up as the drums land */}
          {Array.from({ length: PIPS }, (_, i) => {
            const a = (i / PIPS) * Math.PI * 2 - Math.PI / 2;
            const r = L.plate / 2 + 13;
            const t = SLIDE.spin + ((done - SLIDE.spin) * i) / PIPS;
            // one in six is a touch bigger, like the hours on a clock
            const pip = i % 6 === 0 ? 5.5 : 4;
            return (
              <View key={i} style={{ position: 'absolute', left: L.plate / 2 + Math.cos(a) * r - pip / 2, top: L.plate / 2 + Math.sin(a) * r - pip / 2, width: pip, height: pip, borderRadius: pip / 2 }}>
                <View style={{ ...fill, borderRadius: pip / 2, backgroundColor: ink, opacity: 0.22 }} />
                {open ? <Animated.View style={{ ...fill, borderRadius: pip / 2, backgroundColor: '#F6DC8A', opacity: open.interpolate({ inputRange: [0, t, Math.min(0.99, t + 0.012), 1], outputRange: [0, 0, 1, 1] }) }} /> : null}
                {green ? <Animated.View style={{ ...fill, borderRadius: pip / 2, backgroundColor: '#3DDC84', opacity: green }} /> : null}
              </View>
            );
          })}
          {idle && canUnlock ? (
            <Animated.View style={{ ...fill, transform: [{ rotate: orbit }] }}>
              <View style={{ position: 'absolute', left: L.plate / 2 - 2.5, top: -15.5, width: 5, height: 5, borderRadius: 3, backgroundColor: look.seam }} />
              <View style={{ position: 'absolute', left: L.plate / 2 - 9, top: -14.5, width: 4, height: 3, borderRadius: 2, backgroundColor: look.seam, opacity: 0.45 }} />
            </Animated.View>
          ) : null}
          {ping ? (
            <Animated.View
              style={{
                ...fill,
                borderRadius: L.plate / 2,
                borderWidth: 2,
                borderColor: '#3DDC84',
                opacity: ping.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.8, 0] }),
                transform: [{ scale: ping.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
              }}
            />
          ) : null}
          <Animated.View style={{ transform: [{ scale: press }, { translateX: Animated.multiply(shakeX, 0.5) }] }}>
            <Animated.View style={rim ? { transform: [{ rotate: rim }] } : undefined}>
              <Plate size={L.plate} />
            </Animated.View>
            {/* light moving round the rim */}
            {idle ? (
              <Animated.View style={{ ...fill, transform: [{ rotate: counter }] }}>
                <Svg width={L.plate} height={L.plate} viewBox="0 0 100 100">
                  <Path d="M50 6.5A43.5 43.5 0 0 1 80.8 19.2" fill="none" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              </Animated.View>
            ) : null}
            {/* a line of light reads the print */}
            {idle && canUnlock ? (
              <View style={{ position: 'absolute', left: L.plate * 0.15, top: L.plate * 0.15, width: L.plate * 0.7, height: L.plate * 0.7, borderRadius: L.plate * 0.35, overflow: 'hidden' }}>
                <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: L.plate * 0.35 - 7, height: 14, opacity: scanning ? 0.9 : 0.5, transform: [{ translateY: Animated.multiply(sweep, L.plate * 0.3) }] }}>
                  <Svg width={L.plate * 0.7} height={14}>
                    <Defs>
                      <LinearGradient id="slideSweep" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
                        <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.9} />
                        <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Rect width={L.plate * 0.7} height={14} fill="url(#slideSweep)" />
                  </Svg>
                </Animated.View>
              </View>
            ) : null}
            <View style={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View style={{ position: 'absolute', opacity: lamp ? lamp.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }}>
                <Svg width={L.plate * 0.36} height={L.plate * 0.36} viewBox="0 0 24 24" fill="none" stroke="#4A3206" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                  <Path d={ICONS.fingerprint} />
                </Svg>
              </Animated.View>
              {lamp ? (
                <Animated.View style={{ position: 'absolute', opacity: lamp, transform: [{ scale: lamp.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
                  <Svg width={L.plate * 0.38} height={L.plate * 0.38} viewBox="0 0 24 24" fill="none" stroke="#1F6B3A" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
                    <Path d={ICONS.check} />
                  </Svg>
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
          {/* the jewel over the plate: red while locked, amber while the drums turn, green when the bolts are out */}
          <View style={{ position: 'absolute', left: L.plate / 2 - 8, top: -26, width: 16, height: 16, borderRadius: 8, backgroundColor: '#D9A93A', borderWidth: 1, borderColor: '#7A560E', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#3A1512', overflow: 'hidden' }}>
              <Animated.View style={{ ...fill, backgroundColor: failed ? '#FF4A3D' : '#E0483C', opacity: lamp ? 0 : scanning ? blink : beat }} />
              {amber ? <Animated.View style={{ ...fill, backgroundColor: '#FFB020', opacity: amber }} /> : null}
              {green ? <Animated.View style={{ ...fill, backgroundColor: '#3DDC84', opacity: green }} /> : null}
              <View style={{ position: 'absolute', left: 2, top: 1.5, width: 3, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF', opacity: 0.6 }} />
            </View>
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

        {/* the name, cut into the kick plate */}
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.kickY, height: L.kick, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
          <Text style={{ fontSize: L.small ? 13 : 15, fontWeight: '800', letterSpacing: 5, color: '#4A3206', ...CUT }}>TIJORI</Text>
          <Text style={{ fontSize: 8, fontWeight: '700', letterSpacing: 2.2, color: '#4A3206', opacity: 0.75, ...CUT }}>STRONGROOM No. 2</Text>
        </View>

        <Animated.View pointerEvents="none" style={{ ...fill, backgroundColor: p.neg, opacity: redFlash }} />
        {/* the door has thickness: a brass-trimmed edge, light from inside along it, and the shadow it throws on what is behind */}
        {open ? (
          <>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: width - 120, top: 0, bottom: 0, width: 120, opacity: seam! }}>
              <Svg width={120} height={height}>
                <Defs>
                  <LinearGradient id="slideSpill" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={look.seam} stopOpacity={0} />
                    <Stop offset="1" stopColor={look.seam} stopOpacity={0.34} />
                  </LinearGradient>
                </Defs>
                <Rect width={120} height={height} fill="url(#slideSpill)" />
              </Svg>
            </Animated.View>
            <Svg pointerEvents="none" width={104} height={height} style={{ position: 'absolute', left: width, top: 0 }}>
              <Defs>
                <LinearGradient id="slideEdge" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFF3C4" />
                  <Stop offset="0.12" stopColor="#D9A93A" />
                  <Stop offset="0.2" stopColor={mix(wall, '#000000', 0.35)} />
                  <Stop offset="1" stopColor={mix(wall, '#000000', 0.7)} />
                </LinearGradient>
                <LinearGradient id="slideShadow" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#000000" stopOpacity={0.5} />
                  <Stop offset="0.35" stopColor="#000000" stopOpacity={0.18} />
                  <Stop offset="1" stopColor="#000000" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width={20} height={height} fill="url(#slideEdge)" />
              <Rect x={20} width={84} height={height} fill="url(#slideShadow)" />
            </Svg>
          </>
        ) : null}
      </Animated.View>

      {/* the rail belongs to the wall: it stays while the door rolls, then goes */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: L.railY, height: 34, ...(railOut ? { opacity: railOut, transform: [{ translateY: thud! }] } : {}) }}>
        <Svg width={width} height={34}>
          <Defs>
            <LinearGradient id="slideRail" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#8E9190" />
              <Stop offset="0.25" stopColor="#FDFDFB" />
              <Stop offset="0.6" stopColor="#9DA09D" />
              <Stop offset="1" stopColor="#3D4040" />
            </LinearGradient>
          </Defs>
          <Rect y={L.wheelR + 9} width={width} height={5} fill="#000000" fillOpacity={0.28} />
          <Rect y={L.wheelR + 2} width={width} height={8} fill="url(#slideRail)" />
          {/* the rail is bolted to the wall, and ends in a rubber buffer the door stops against */}
          {Array.from({ length: railBolts }, (_, i) => (
            <Screw key={i} cx={((i + 0.5) * width) / railBolts} cy={L.wheelR + 6} r={1.7} turn={i * 50 + 15} steel />
          ))}
          <Rect x={-2} y={L.wheelR - 3} width={8} height={18} rx={2.5} fill="#1E2022" />
          <Rect x={-2} y={L.wheelR - 3} width={8} height={18} rx={2.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth={0.8} />
          <Rect x={4.2} y={L.wheelR} width={0.9} height={12} fill="#FFFFFF" fillOpacity={0.14} />
        </Svg>
      </Animated.View>
      {/* the door meets the buffer at the far end of the rail */}
      {open
        ? SPARKS.slice(0, 10).map((k, i) => {
            const from = SLIDE.land - 0.005;
            const to = Math.min(0.995, from + 0.05 + k.late * 0.08);
            return (
              <Animated.View
                key={i}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 2,
                  top: L.railY + L.wheelR + 4,
                  width: k.size * 3,
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: i % 3 ? '#FFE9A8' : '#FFFFFF',
                  opacity: open.interpolate({ inputRange: [0, from, from + 0.008, to, 1], outputRange: [0, 0, 1, 0, 0] }),
                  transform: [
                    { translateX: open.interpolate({ inputRange: [0, from, to, 1], outputRange: [0, 0, k.far * 1.3, k.far * 1.3], easing: Easing.out(Easing.quad) }) },
                    { translateY: open.interpolate({ inputRange: [0, from, to, 1], outputRange: [0, 0, k.fall * 1.6 - 14, k.fall * 1.6 - 14] }) },
                    { rotate: `${(i % 5) * 12 - 10}deg` },
                  ],
                }}
              />
            );
          })
        : null}
    </View>
  );
}
