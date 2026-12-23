import { Animated, Easing, View } from 'react-native';
import { HAS_LOCK_FX, LeverImpact, VaultBurst } from './lock-fx';
import { Screw } from './lock-bits';
import { familyFor } from './text';
import { lockLook } from '../lib/lock-look';
import { ICONS, useTheme } from '../lib/theme';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

/** Where each part of the door opening happens, as shares of the whole effect (0 to 1). */
export const OPEN = { zoom: 0.11, turnA: 0.27, turnB: 0.41, turnC: 0.47, lever: 0.56, swing: 0.57 } as const;
/** How long the whole opening takes. The unlock sound is cut to the same length. */
export const OPEN_MS = 1600;

const BRASS = ['#FFF3C4', '#D9A93A', '#F6DC8A', '#9A6E14', '#E2BC5A'];

function Brass({ id }: { id: string }) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      {BRASS.map((c, i) => (
        <Stop key={i} offset={i / (BRASS.length - 1)} stopColor={c} />
      ))}
    </LinearGradient>
  );
}

/** The combination dial: brass rim, black face with ticks, brass knob with a grip line so its turning shows. */
function Dial({ size }: { size: number }) {
  const major = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5;
    return `M${50 + Math.sin(a) * 37.5} ${50 - Math.cos(a) * 37.5}L${50 + Math.sin(a) * 42.5} ${50 - Math.cos(a) * 42.5}`;
  }).join('');
  // a middle-length mark at every five, between the long ones
  const half = Array.from({ length: 10 }, (_, i) => {
    const a = ((i + 0.5) * Math.PI) / 5;
    return `M${50 + Math.sin(a) * 37.4} ${50 - Math.cos(a) * 37.4}L${50 + Math.sin(a) * 42.3} ${50 - Math.cos(a) * 42.3}`;
  }).join('');
  const circ = 2 * Math.PI * 40;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="lockDial" />
      </Defs>
      <Circle cx={50} cy={50} r={49} fill="url(#lockDial)" />
      <Circle cx={50} cy={50} r={49} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={0.8} />
      {/* the bezel is reeded like a coin's edge, with a bright lip where it steps down to the face */}
      <Circle cx={50} cy={50} r={47} fill="none" stroke="#5A3F08" strokeOpacity={0.24} strokeWidth={2.2} strokeDasharray="0.45 1.05" />
      <Circle cx={50} cy={50} r={45.2} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={0.5} />
      <Circle cx={50} cy={50} r={44.5} fill="#131416" />
      <Circle cx={50} cy={50} r={40} fill="none" stroke="#F3F0E6" strokeOpacity={0.75} strokeWidth={4} strokeDasharray={`0.7 ${(circ / 50 - 0.7).toFixed(3)}`} />
      <Path d={half} stroke="#F3F0E6" strokeOpacity={0.9} strokeWidth={0.95} strokeLinecap="round" />
      <Path d={major} stroke="#F3F0E6" strokeWidth={1.6} strokeLinecap="round" />
      {/* hairlines printed on the face, and a red mark at nought */}
      <Circle cx={50} cy={50} r={35.7} fill="none" stroke="#F3F0E6" strokeOpacity={0.3} strokeWidth={0.35} />
      <Circle cx={50} cy={50} r={24.8} fill="none" stroke="#F3F0E6" strokeOpacity={0.2} strokeWidth={0.35} />
      <Path d="M50 13.4L51.5 16.1H48.5Z" fill="#E0483C" />
      {Array.from({ length: 10 }, (_, i) => (
        <G key={i} rotation={i * 36} origin="50, 50">
          <SvgText x={50} y={21.9} fontSize={6} fontFamily={familyFor('700')} fill="#F3F0E6" textAnchor="middle">
            {i * 10}
          </SvgText>
        </G>
      ))}
      <Circle cx={50} cy={50} r={22.5} fill="#2A2C2F" />
      <Circle cx={50} cy={50} r={22.2} fill="none" stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={0.5} />
      <Circle cx={50} cy={50} r={19} fill="url(#lockDial)" />
      <Circle cx={50} cy={50} r={19} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.8} />
      <Rect x={48.4} y={33} width={3.2} height={13} rx={1.6} fill="#6B4A0C" fillOpacity={0.8} />
      <Rect x={51.2} y={34} width={0.5} height={11} rx={0.25} fill="#FFFFFF" fillOpacity={0.45} />
      {/* a dimple at the knob's centre, where the lathe held it */}
      <Circle cx={50} cy={50} r={2.3} fill="#6B4A0C" fillOpacity={0.4} />
      <Circle cx={50.3} cy={50.5} r={1.5} fill="#FFF6D2" fillOpacity={0.55} />
      <Circle cx={50} cy={50} r={10} fill="none" stroke="#6B4A0C" strokeOpacity={0.3} strokeWidth={1} />
      {/* knurled grip round the knob, so its turning reads */}
      <Circle cx={50} cy={50} r={17.6} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={2.4} strokeDasharray="0.9 1.4" />
      <Circle cx={45.5} cy={44.5} r={4.2} fill="#FFFFFF" fillOpacity={0.28} />
      {/* glass over the face: one soft arc of light */}
      <Path d="M14 40A38 38 0 0 1 62 13.5" fill="none" stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={5} strokeLinecap="round" />
    </Svg>
  );
}

/** The vault wheel: a brass ring on five spokes with a grip at the end of each. Spinning it pulls the bolts back. */
function Wheel({ size }: { size: number }) {
  const spokes = Array.from({ length: 5 }, (_, i) => i * 72);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="lockWheel" />
        <LinearGradient id="lockSpoke" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#8A6212" />
          <Stop offset="0.4" stopColor="#FFF0B8" />
          <Stop offset="1" stopColor="#8A6212" />
        </LinearGradient>
      </Defs>
      {spokes.map((a) => (
        <G key={a} rotation={a} origin="50, 50">
          <Rect x={47.2} y={6} width={5.6} height={44} rx={2.8} fill="url(#lockSpoke)" />
          {/* a collar where the spoke screws into the hub */}
          <Rect x={46.4} y={28} width={7.2} height={3.4} rx={1.1} fill="url(#lockSpoke)" stroke="#5A3F08" strokeOpacity={0.7} strokeWidth={0.5} />
          <Circle cx={50} cy={6.5} r={5.6} fill="url(#lockWheel)" />
          <Circle cx={50} cy={6.5} r={5.6} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.7} />
          <Circle cx={50} cy={6.5} r={3.5} fill="none" stroke="#6B4A0C" strokeOpacity={0.35} strokeWidth={0.5} />
          <Circle cx={48.4} cy={4.8} r={1.5} fill="#FFFFFF" fillOpacity={0.6} />
        </G>
      ))}
      <Circle cx={50} cy={50} r={34} fill="none" stroke="#5A3F08" strokeWidth={8.4} />
      <Circle cx={50} cy={50} r={34} fill="none" stroke="url(#lockWheel)" strokeWidth={7} />
      <Circle cx={50} cy={50} r={36.4} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
      {/* the rim is cast with a fine grip, and has a dark inner edge so it reads as round bar */}
      <Circle cx={50} cy={50} r={34} fill="none" stroke="#5A3F08" strokeOpacity={0.17} strokeWidth={4.6} strokeDasharray="0.35 1.25" />
      <Circle cx={50} cy={50} r={30.7} fill="none" stroke="#3A2804" strokeOpacity={0.5} strokeWidth={0.7} />
      <Circle cx={50} cy={50} r={32.2} fill="none" stroke="#FFFFFF" strokeOpacity={0.2} strokeWidth={0.4} />
      {/* a wide hub: the fingerprint sits here */}
      <Circle cx={50} cy={50} r={19} fill="#5A3F08" />
      <Circle cx={50} cy={50} r={17.6} fill="url(#lockWheel)" />
      <Circle cx={50} cy={50} r={15.2} fill="#F6DC8A" fillOpacity={0.55} />
      <Circle cx={50} cy={50} r={15.2} fill="none" stroke="#6B4A0C" strokeOpacity={0.45} strokeWidth={0.7} />
      {/* a ring of beads round the hub */}
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return <Circle key={i} cx={50 + Math.sin(a) * 16.4} cy={50 - Math.cos(a) * 16.4} r={0.62} fill="#5A3F08" fillOpacity={0.6} />;
      })}
      <Path d="M37 44A14 14 0 0 1 56 36.6" fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

/** A brass keeper screwed to the door, which a locking rod slides through. */
function Guide({ thick, upright }: { thick: number; upright?: boolean }) {
  const long = thick + 20;
  const w = upright ? long : 13;
  const h = upright ? 13 : long;
  return (
    <Svg width={w + 2} height={h + 3} viewBox={`-1 -1 ${w + 2} ${h + 3}`}>
      <Defs>
        <LinearGradient id={upright ? 'lockGuideV' : 'lockGuideH'} x1="0" y1="0" x2={upright ? '0' : '1'} y2={upright ? '1' : '0'}>
          <Stop offset="0" stopColor="#8A6212" />
          <Stop offset="0.35" stopColor="#FFF0B8" />
          <Stop offset="0.7" stopColor="#D9A93A" />
          <Stop offset="1" stopColor="#7A560E" />
        </LinearGradient>
      </Defs>
      <Rect x={0.6} y={1.6} width={w} height={h} rx={3.5} fill="#000000" fillOpacity={0.35} />
      <Rect x={0} y={0} width={w} height={h} rx={3.5} fill={`url(#${upright ? 'lockGuideV' : 'lockGuideH'})`} stroke="#4A3206" strokeWidth={0.8} />
      <Screw cx={upright ? 4.6 : 6.5} cy={upright ? 6.5 : 4.6} r={1.9} turn={25} />
      <Screw cx={upright ? w - 4.6 : 6.5} cy={upright ? 6.5 : h - 4.6} r={1.9} turn={-50} />
    </Svg>
  );
}

/** One locking rod: round brass bar, lit along the top, with a square head at its far end. */
function Rod({ length, thick, flip, upright }: { length: number; thick: number; /** Head on the right. */ flip?: boolean; /** Runs down, head at the bottom. */ upright?: boolean }) {
  const w = upright ? thick : length;
  const h = upright ? length : thick;
  const head = thick + 8;
  const hx = upright ? -4 : flip ? w - head : 0;
  const hy = upright ? h - head : -4;
  return (
    <Svg
      width={w + (upright ? 8 : 0)}
      height={h + (upright ? 0 : 8)}
      viewBox={`${upright ? -4 : 0} ${upright ? 0 : -4} ${w + (upright ? 8 : 0)} ${h + (upright ? 0 : 8)}`}
      style={{ position: 'absolute', left: upright ? -4 : 0, top: upright ? 0 : -4 }}
    >
      <Defs>
        <LinearGradient id={upright ? 'lockRodV' : 'lockRodH'} x1="0" y1="0" x2={upright ? '1' : '0'} y2={upright ? '0' : '1'}>
          <Stop offset="0" stopColor="#7A560E" />
          <Stop offset="0.3" stopColor="#FFF0B8" />
          <Stop offset="0.55" stopColor="#D9A93A" />
          <Stop offset="1" stopColor="#5A3F08" />
        </LinearGradient>
        <LinearGradient id="lockRodHead" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFF0B8" />
          <Stop offset="0.45" stopColor="#D9A93A" />
          <Stop offset="1" stopColor="#8A6212" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} rx={thick / 2 - 2} fill={`url(#${upright ? 'lockRodV' : 'lockRodH'})`} stroke="#4A3206" strokeWidth={0.8} />
      {/* the head is a cast block: bevelled, pinned to the rod, with a band where the rod enters it */}
      <Rect x={hx + (upright ? 0 : flip ? -3.5 : head)} y={hy + (upright ? -3.5 : 0)} width={upright ? head : 3.5} height={upright ? 3.5 : head} rx={1.2} fill="#7A560E" stroke="#4A3206" strokeWidth={0.6} />
      <Rect x={hx} y={hy} width={head} height={head} rx={3} fill="url(#lockRodHead)" stroke="#4A3206" strokeWidth={1} />
      <Rect x={hx + 2.4} y={hy + 2.4} width={head - 4.8} height={head - 4.8} rx={1.6} fill="none" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={0.7} />
      <Screw cx={hx + head / 2} cy={hy + head / 2} r={head * 0.17} turn={upright ? 70 : flip ? -20 : 35} />
    </Svg>
  );
}

/** A soft dark pool under a part, so it stands off the door. */
function Shadow({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="lockShadow" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0.62" stopColor="#000000" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={50} r={50} fill="url(#lockShadow)" />
    </Svg>
  );
}

/** Where the dial and the wheel sit on a door of this size. The words stand in the gap between them. */
export function doorLayout(width: number, height: number) {
  const dial = Math.round(Math.min(width * 0.46, 210, height * 0.22));
  const wheel = Math.round(Math.min(width * 0.52, 236, height * 0.25));
  const dialY = height * 0.3;
  const wheelY = height * 0.68;
  return { cx: width / 2, dial, dialY, wheel, wheelY, wordsY: (dialY + dial / 2 + wheelY - wheel / 2) / 2 };
}

const ZERO = new Animated.Value(0);
const ONE = new Animated.Value(1);
const GLYPH_INK = '#4A3206';

/**
 * The door's hardware. It stands on the door the whole time: a numbered dial, three lamps over it, and a vault wheel
 * with the fingerprint in its hub and rods out to the frame.
 * Locked: the parts arrive and the rods shoot home, the dial idles a number at a time, one lamp glows red.
 * Opening (`open` runs 0 to 1): a green tick lands on the hub, the dial runs the combination and lights the lamps,
 * the wheel spins and pulls the rods back. The caller swings the door.
 */
export function DoorHardware({
  open,
  width,
  height,
  ink,
  intro = ONE,
  press = ONE,
  shake = ZERO,
  pulse = ZERO,
  idleTurn,
  scanTurn,
  scanning,
}: {
  open?: Animated.Value | undefined;
  width: number;
  height: number;
  ink: string;
  /** 0 to 1 as the locked door arrives. */
  intro?: Animated.Value;
  /** The wheel's size under a finger. */
  press?: Animated.Value;
  /** 0 to 1 once on a fingerprint that did not match. */
  shake?: Animated.Value;
  /** 0 to 1 over and over while locked: rings off the wheel and the red lamp. */
  pulse?: Animated.Value;
  /** The dial idling, as a rotation. */
  idleTurn?: Animated.AnimatedInterpolation<string> | undefined;
  /** The dial hunting while the phone checks the finger, as a rotation. */
  scanTurn?: Animated.AnimatedInterpolation<string> | undefined;
  scanning?: boolean | undefined;
}) {
  const { design } = useTheme();
  const { cx, dial, dialY, wheel, wheelY } = doorLayout(width, height);
  const o = open ?? ZERO;
  const back = Easing.out(Easing.back(1.5));
  // the whole door gives a little under the accepted finger
  const give = o.interpolate({ inputRange: [0, OPEN.zoom * 0.45, OPEN.zoom, 1], outputRange: [1, 0.982, 1, 1] });
  const turn = o.interpolate({ inputRange: [0, OPEN.zoom, OPEN.turnA, OPEN.turnB, OPEN.turnC, 1], outputRange: ['0deg', '0deg', '215deg', '70deg', '128deg', '128deg'], easing: Easing.inOut(Easing.quad) });
  // the rods that hold the door shut slide back towards the wheel as it spins
  const draw = o.interpolate({ inputRange: [0, OPEN.turnB + 0.02, OPEN.lever, 1], outputRange: [0, 0, 1, 1], easing: Easing.inOut(Easing.cubic) });
  // ...and shoot out to the frame when the door locks, a hair too far, then sit
  const shoot = intro.interpolate({ inputRange: [0, 0.5, 0.74, 0.84, 1], outputRange: [1, 1, -0.12, 0, 0] });
  const rodAt = Animated.add(draw, shoot);
  const rod = Math.max(12, Math.round(wheel * 0.07));
  const reach = { left: cx - wheel / 2 + 14 - 34, right: width - 58 - (cx + wheel / 2 - 14), down: height - 46 - (wheelY + wheel / 2 - 14) };
  const rodHead = rod + 8;
  // the bare length of rod between the wheel and the rod's head
  const leftFree = cx - wheel / 2 - 34 - rodHead;
  const downFree = height - 46 - rodHead - (wheelY + wheel / 2);
  const stops = [OPEN.turnA, OPEN.turnB, OPEN.turnC];
  const spin = o.interpolate({ inputRange: [0, OPEN.turnB, OPEN.lever, 1], outputRange: ['0deg', '0deg', '-432deg', '-432deg'], easing: Easing.inOut(Easing.cubic) });
  // locking: the wheel turns the rods home
  const lockSpin = intro.interpolate({ inputRange: [0, 0.42, 0.8, 1], outputRange: ['150deg', '150deg', '0deg', '0deg'], easing: Easing.out(Easing.cubic) });
  // a wrong finger: the wheel is tried and held by the bolts
  const tried = shake.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1], outputRange: ['0deg', '-11deg', '8deg', '-5deg', '3deg', '-1deg', '0deg'] });
  const dialIn = intro.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1, 1], easing: back });
  const dialFade = intro.interpolate({ inputRange: [0, 0.28, 1], outputRange: [0, 1, 1] });
  const wheelIn = intro.interpolate({ inputRange: [0, 0.14, 0.62, 1], outputRange: [0.6, 0.6, 1, 1], easing: back });
  const wheelFade = intro.interpolate({ inputRange: [0, 0.14, 0.42, 1], outputRange: [0, 0, 1, 1] });
  const rodFade = intro.interpolate({ inputRange: [0, 0.48, 0.6, 1], outputRange: [0, 0, 1, 1] });
  const redGlow = shake.interpolate({ inputRange: [0, 0.08, 0.6, 1], outputRange: [0, 1, 1, 0] });
  const armed = Animated.multiply(pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] }), o.interpolate({ inputRange: [0, 0.02, 1], outputRange: [1, 0, 0] }));
  const ring = (from: number) => ({
    scale: pulse.interpolate({ inputRange: [0, from, 1], outputRange: [1, 1, 1.42] }),
    opacity: pulse.interpolate({ inputRange: [0, from, from + 0.05, 1], outputRange: [0, 0, 0.42, 0] }),
  });
  const hub = wheel * 0.34;
  const printFade = o.interpolate({ inputRange: [0, OPEN.zoom * 0.35, 1], outputRange: [1, 0, 0] });
  const tickFade = o.interpolate({ inputRange: [0, OPEN.zoom * 0.3, OPEN.zoom * 0.6, OPEN.lever, OPEN.swing + 0.1, 1], outputRange: [0, 0, 1, 1, 1, 1] });
  const tickPop = o.interpolate({ inputRange: [0, OPEN.zoom * 0.3, OPEN.zoom, 1], outputRange: [0.3, 0.3, 1, 1], easing: Easing.out(Easing.back(2.4)) });
  const at = (x: number, y: number, size: number) => ({ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }) as const;
  const lampW = Math.round(dial * 0.4);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, transform: [{ scale: give }] }}>
      <Animated.View style={{ ...at(cx + 5, dialY + 9, dial * 1.22), opacity: dialFade }}>
        <Shadow size={dial * 1.22} />
      </Animated.View>
      <Animated.View style={{ ...at(cx + 5, wheelY + 10, wheel * 1.12), opacity: wheelFade }}>
        <Shadow size={wheel * 1.12} />
      </Animated.View>
      {/* rings of light off the wheel while it waits for a finger */}
      {!open
        ? [ring(0), ring(0.38)].map((r, k) => (
            <Animated.View key={k} style={{ ...at(cx, wheelY, wheel), borderRadius: wheel / 2, borderWidth: 1.5, borderColor: ink, opacity: Animated.multiply(r.opacity, wheelFade), transform: [{ scale: r.scale }] }} />
          ))
        : null}
      {/* the phone is checking the finger: an arc runs round the wheel */}
      {scanning && !open && scanTurn ? (
        <Animated.View style={{ ...at(cx, wheelY, wheel + 26), transform: [{ rotate: scanTurn }] }}>
          <Svg width={wheel + 26} height={wheel + 26}>
            <Circle cx={(wheel + 26) / 2} cy={(wheel + 26) / 2} r={wheel / 2 + 10} fill="none" stroke={ink} strokeOpacity={0.16} strokeWidth={2} />
            <Circle cx={(wheel + 26) / 2} cy={(wheel + 26) / 2} r={wheel / 2 + 10} fill="none" stroke={lockLook(design).seam} strokeWidth={3.5} strokeLinecap="round" strokeDasharray={`${wheel * 0.7} ${wheel * 4}`} />
          </Svg>
        </Animated.View>
      ) : null}
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: dialFade }}>
        {/* the mark above the dial that the numbers turn past: a small brass pointer */}
        <Svg width={16} height={14} style={{ position: 'absolute', left: cx - 8, top: dialY - dial / 2 - 16 }}>
          <Path d="M2 1H14L8 11.5Z" fill="#000000" fillOpacity={0.35} transform="translate(0.7 1.2)" />
          <Path d="M2 1H14L8 11.5Z" fill="#E2BC5A" stroke="#4A3206" strokeWidth={1} strokeLinejoin="round" />
          <Path d="M4.3 2.5H8V8.6Z" fill="#FFF6D2" fillOpacity={0.75} />
        </Svg>
        {/* three lamps. Locked: the first glows red. Opening: one lights as each number lands, then all go green. Wrong finger: all red. */}
        <View
          style={{
            position: 'absolute',
            left: cx - lampW / 2,
            top: dialY - dial / 2 - 38,
            width: lampW,
            height: 18,
            borderRadius: 9,
            backgroundColor: '#0B120E',
            borderWidth: 1,
            borderColor: '#6B4A0C',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-evenly',
          }}
        >
          {[4, lampW - 9].map((x) => (
            <View key={x} style={{ position: 'absolute', left: x, top: 6.5, width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#8A6212' }} />
          ))}
          {stops.map((t, i) => (
            <View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#3A2C10' }}>
              <View style={{ position: 'absolute', left: -2, top: -2, width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: '#8A6212' }} />
              {i === 0 ? <Animated.View style={{ position: 'absolute', left: -3, top: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: '#FF5A4A', opacity: Animated.multiply(armed, 0.3) }} /> : null}
              {i === 0 ? <Animated.View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A4A', opacity: armed }} /> : null}
              <Animated.View style={{ position: 'absolute', left: -3, top: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: '#FF5A4A', opacity: Animated.multiply(redGlow, 0.4) }} />
              <Animated.View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A4A', opacity: redGlow }} />
              <Animated.View
                style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#F2B63A', opacity: o.interpolate({ inputRange: [0, t - 0.015, t, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 1, 1, 0, 0] }) }}
              />
              <Animated.View
                style={{
                  position: 'absolute',
                  left: -3,
                  top: -3,
                  width: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: '#5BE38A',
                  opacity: o.interpolate({ inputRange: [0, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 0.35, 0.35] }),
                }}
              />
              <Animated.View
                style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#5BE38A', opacity: o.interpolate({ inputRange: [0, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 1, 1] }) }}
              />
              {/* each lamp is a little glass dome */}
              <View style={{ position: 'absolute', left: 2.2, top: 1.8, width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#FFFFFF', opacity: 0.45 }} />
            </View>
          ))}
        </View>
      </Animated.View>
      {/* locking rods: left to the hinge side, right to the bolts, down to the sill */}
      {reach.left > 20 ? (
        <Animated.View
          style={{ position: 'absolute', left: 34, top: wheelY - rod / 2, width: reach.left, height: rod, opacity: rodFade, transform: [{ translateX: rodAt.interpolate({ inputRange: [-1, 0, 1], outputRange: [-30, 0, 30] }) }] }}
        >
          <Rod length={reach.left} thick={rod} />
        </Animated.View>
      ) : null}
      {reach.right > 20 ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: cx + wheel / 2 - 14,
            top: wheelY - rod / 2,
            width: reach.right,
            height: rod,
            opacity: rodFade,
            transform: [{ translateX: rodAt.interpolate({ inputRange: [-1, 0, 1], outputRange: [30, 0, -30] }) }],
          }}
        >
          <Rod length={reach.right} thick={rod} flip />
        </Animated.View>
      ) : null}
      {reach.down > 20 ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: cx - rod / 2,
            top: wheelY + wheel / 2 - 14,
            width: rod,
            height: reach.down,
            opacity: rodFade,
            transform: [{ translateY: rodAt.interpolate({ inputRange: [-1, 0, 1], outputRange: [30, 0, -30] }) }],
          }}
        >
          <Rod length={reach.down} thick={rod} upright />
        </Animated.View>
      ) : null}
      {/* keepers: the rods slide through them, they stay put */}
      {leftFree >= 30 ? (
        <Animated.View style={{ position: 'absolute', left: 34 + rodHead + leftFree / 2 - 6.5, top: wheelY - rod / 2 - 10, opacity: rodFade }}>
          <Guide thick={rod} />
        </Animated.View>
      ) : null}
      {downFree >= 30 ? (
        <Animated.View style={{ position: 'absolute', left: cx - rod / 2 - 10, top: wheelY + wheel / 2 + downFree / 2 - 6.5, opacity: rodFade }}>
          <Guide thick={rod} upright />
        </Animated.View>
      ) : null}
      <Animated.View style={{ ...at(cx, dialY, dial), opacity: dialFade, transform: [{ scale: dialIn }, { rotate: turn }] }}>
        <Animated.View style={idleTurn ? { transform: [{ rotate: idleTurn }] } : undefined}>
          <Animated.View style={scanTurn ? { transform: [{ rotate: scanTurn }] } : undefined}>
            <Dial size={dial} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <Animated.View style={{ ...at(cx, wheelY, wheel), opacity: wheelFade, transform: [{ scale: Animated.multiply(wheelIn, press) }, { rotate: spin }] }}>
        <Animated.View style={{ transform: [{ rotate: lockSpin }] }}>
          <Animated.View style={{ transform: [{ rotate: tried }] }}>
            <Wheel size={wheel} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      {/* the hub does not turn with the wheel: the fingerprint sits in it, then a green tick when the finger is accepted */}
      <Animated.View style={{ ...at(cx, wheelY, hub), alignItems: 'center', justifyContent: 'center', opacity: wheelFade, transform: [{ scale: Animated.multiply(wheelIn, press) }] }}>
        <Animated.View style={{ position: 'absolute', width: hub, height: hub, borderRadius: hub / 2, backgroundColor: '#FF5A4A', opacity: Animated.multiply(redGlow, 0.55) }} />
        <Animated.View style={{ position: 'absolute', opacity: printFade }}>
          <Svg width={hub * 0.66} height={hub * 0.66} viewBox="0 0 24 24" fill="none" stroke={GLYPH_INK} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
            <Path d={ICONS.fingerprint} />
          </Svg>
        </Animated.View>
        <Animated.View
          style={{
            position: 'absolute',
            width: hub,
            height: hub,
            borderRadius: hub / 2,
            backgroundColor: '#1F9D57',
            borderWidth: 2,
            borderColor: '#E9FFF1',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: tickFade,
            transform: [{ scale: tickPop }],
          }}
        >
          <Svg width={hub * 0.6} height={hub * 0.6} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <Path d={ICONS.check} />
          </Svg>
        </Animated.View>
      </Animated.View>
      {HAS_LOCK_FX && open ? <LeverImpact width={width} height={height} cx={cx} cy={wheelY} r={wheel / 2} ms={520} delay={OPEN_MS * OPEN.lever} color={lockLook(design).seam} /> : null}
    </Animated.View>
  );
}

/** A band of light that slides across the door once, as the wheel starts to spin. */
export function DoorShine({ open, width, height }: { open: Animated.Value; width: number; height: number }) {
  const slide = open.interpolate({ inputRange: [0, OPEN.turnB - 0.06, OPEN.lever, 1], outputRange: [-width, -width, width * 1.4, width * 1.4] });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -height * 0.3, left: 0, width: width * 0.34, height: height * 1.6, transform: [{ translateX: slide }, { rotate: '18deg' }] }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ flex: 1, backgroundColor: '#FFFFFF', opacity: 0.05 }} />
        <View style={{ flex: 2, backgroundColor: '#FFFFFF', opacity: 0.13 }} />
        <View style={{ flex: 1, backgroundColor: '#FFFFFF', opacity: 0.05 }} />
      </View>
    </Animated.View>
  );
}

/** A barrel hinge on the door's left edge. */
function Hinge({ h }: { h: number }) {
  const w = 22;
  return (
    <Svg width={w + 16} height={h} viewBox={`0 0 ${w + 16} ${h}`}>
      <Defs>
        <LinearGradient id="lockHinge" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#6B4A0C" />
          <Stop offset="0.38" stopColor="#FFF0B8" />
          <Stop offset="0.6" stopColor="#E2BC5A" />
          <Stop offset="1" stopColor="#5A3F08" />
        </LinearGradient>
      </Defs>
      <Rect x={w - 4} y={8} width={18} height={h - 16} rx={3} fill="#A87C1E" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={0.8} />
      <Rect x={w + 1} y={10} width={11.5} height={h - 20} rx={2} fill="none" stroke="#FFF0B8" strokeOpacity={0.35} strokeWidth={0.7} />
      <Screw cx={w + 7} cy={18} r={2.7} turn={40} />
      <Screw cx={w + 7} cy={h / 2} r={2.7} turn={-15} />
      <Screw cx={w + 7} cy={h - 18} r={2.7} turn={75} />
      <Rect x={0} y={0} width={w} height={h} rx={w / 2 - 1} fill="url(#lockHinge)" />
      <Rect x={0.4} y={0.4} width={w - 0.8} height={h - 0.8} rx={w / 2 - 1.4} fill="none" stroke="#4A3206" strokeOpacity={0.55} strokeWidth={0.8} />
      {/* the barrel is three knuckles on one pin */}
      <Rect x={0} y={h / 3 - 1} width={w} height={2} fill="#2A1C04" fillOpacity={0.7} />
      <Rect x={0} y={h / 3 + 1} width={w} height={0.8} fill="#FFFFFF" fillOpacity={0.3} />
      <Rect x={0} y={(h * 2) / 3 - 1} width={w} height={2} fill="#2A1C04" fillOpacity={0.7} />
      <Rect x={0} y={(h * 2) / 3 + 1} width={w} height={0.8} fill="#FFFFFF" fillOpacity={0.3} />
    </Svg>
  );
}

/**
 * The rest of the door, there the whole time it is locked: hinges down the left, rivets in the corners, and three bolts on the right
 * that pull back into the door when the lever drops.
 */
export function DoorFittings({ open, width, height }: { /** Left out while the door just stands locked. */ open?: Animated.Value | undefined; width: number; height: number }) {
  const pull = open?.interpolate({ inputRange: [0, OPEN.turnB, OPEN.lever, 1], outputRange: [0, 0, -30, -30], easing: Easing.out(Easing.cubic) });
  const hingeH = 84;
  const rivet = (left: number, top: number) => (
    <Svg key={`${left}-${top}`} width={16} height={16} style={{ position: 'absolute', left: left - 8, top: top - 8 }}>
      <Circle cx={8.6} cy={9.2} r={6.2} fill="#000000" fillOpacity={0.35} />
      <Circle cx={8} cy={8} r={6} fill="#D9A93A" stroke="#6B4A0C" strokeWidth={1} />
      <Circle cx={8} cy={8} r={3.7} fill="none" stroke="#8A6212" strokeOpacity={0.55} strokeWidth={0.6} />
      <Circle cx={6.2} cy={6} r={1.7} fill="#FFF6D2" fillOpacity={0.85} />
    </Svg>
  );
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      {/* light falls on the middle of the door, the edges sit in shadow */}
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id="lockVignette" cx="42%" cy="34%" rx="85%" ry="72%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.09} />
            <Stop offset="0.5" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.42} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#lockVignette)" />
      </Svg>
      {/* the raised panel of the door: lit along the top and left, dark along the bottom and right */}
      <View style={{ position: 'absolute', top: 27, left: 27, right: 25, bottom: 25, borderRadius: 26, borderWidth: 2, borderColor: '#000000', opacity: 0.3 }} />
      <View style={{ position: 'absolute', top: 25, left: 25, right: 27, bottom: 27, borderRadius: 26, borderWidth: 1.5, borderColor: '#FFFFFF', opacity: 0.16 }} />
      {[0.2, 0.8].map((f) => (
        <View key={f} style={{ position: 'absolute', left: 0, top: height * f - hingeH / 2 }}>
          <Hinge h={hingeH} />
        </View>
      ))}
      {[0.16, 0.68, 0.88].map((f) => (
        <View key={f} style={{ position: 'absolute', right: 0, top: height * f - 15, width: 58, height: 30, borderTopLeftRadius: 8, borderBottomLeftRadius: 8, backgroundColor: '#0B120E', overflow: 'hidden', justifyContent: 'center' }}>
          <Animated.View style={{ marginLeft: 26, width: 36, height: 18, borderRadius: 4, backgroundColor: '#D9A93A', borderWidth: 1, borderColor: '#6B4A0C', ...(pull ? { transform: [{ translateX: pull }] } : {}) }}>
            <View style={{ height: 5, marginTop: 2, marginHorizontal: 3, borderRadius: 3, backgroundColor: '#FFF0B8', opacity: 0.7 }} />
          </Animated.View>
        </View>
      ))}
      {rivet(40, 40)}
      {rivet(width - 40, 40)}
      {rivet(40, height - 40)}
      {rivet(width - 40, height - 40)}
    </Animated.View>
  );
}

/** The door's thickness: a dark steel side on its opening edge that widens as the door turns away. */
export function DoorEdge({ open }: { open: Animated.Value }) {
  const grow = open.interpolate({ inputRange: [0, OPEN.swing, 1], outputRange: [0, 0, 1] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 46, backgroundColor: '#0E1712', borderLeftWidth: 2, borderLeftColor: '#D9A93A', transformOrigin: 'right center', transform: [{ scaleX: grow }] }}
    >
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 8, width: 3, backgroundColor: '#FFFFFF', opacity: 0.12 }} />
    </Animated.View>
  );
}

/** Sparkles that fly out of the safe: the same every time, spread round the circle with a little unevenness. */
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const r = (n: number) => (((Math.sin((i + 1) * 12.9898 * n) * 43758.5453) % 1) + 1) % 1;
  return { angle: (i / 18) * Math.PI * 2 + r(1) * 0.5, far: 0.28 + r(2) * 0.42, size: 16 + Math.round(r(3) * 24), wait: r(4) * 0.1, turn: `${Math.round(60 + r(5) * 120)}deg` };
});

/** Gold coins that jump out of the safe and fall away, each on its own arc, flipping as it goes. */
const COINS = Array.from({ length: 10 }, (_, i) => {
  const r = (n: number) => (((Math.sin((i + 3) * 78.233 * n) * 43758.5453) % 1) + 1) % 1;
  return { dx: (i % 2 ? 1 : -1) * (0.08 + r(1) * 0.42), up: 0.1 + r(2) * 0.2, size: 26 + Math.round(r(3) * 16), wait: r(4) * 0.08, flips: 2 + Math.round(r(5) * 2) };
});

function Coin({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <Brass id="lockCoin" />
      </Defs>
      <Circle cx={20} cy={20} r={19} fill="url(#lockCoin)" />
      <Circle cx={20} cy={20} r={19} fill="none" stroke="#6B4A0C" strokeWidth={1.2} />
      <Circle cx={20} cy={20} r={14.5} fill="none" stroke="#6B4A0C" strokeOpacity={0.55} strokeWidth={1} />
      <SvgText x={20} y={26.5} fontSize={18} fontWeight="800" fill="#6B4A0C" textAnchor="middle">
        ₹
      </SvgText>
    </Svg>
  );
}

/** What shows behind the opening door: the safe's dark frame round the app, warm light with slow rays from the middle, sparkles flying out and gold coins tumbling down. All of it fades as the door clears. */
export function SafeInside({ open, width, height }: { open: Animated.Value; width: number; height: number }) {
  const { design } = useTheme();
  const light = open.interpolate({ inputRange: [0, OPEN.swing, OPEN.swing + 0.12, 1], outputRange: [0, 1, 0.85, 0] });
  const frame = open.interpolate({ inputRange: [0, OPEN.swing + 0.2, 1], outputRange: [1, 1, 0] });
  const rays = open.interpolate({ inputRange: [0, OPEN.swing, OPEN.swing + 0.14, 1], outputRange: [0, 0, 1, 0] });
  const sweep = open.interpolate({ inputRange: [0, OPEN.swing, 1], outputRange: ['0deg', '0deg', '38deg'] });
  const reach = Math.hypot(width, height) * 0.75;
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <View pointerEvents="none" style={fill}>
      {HAS_LOCK_FX ? (
        <VaultBurst width={width} height={height} ms={OPEN_MS * (1 - OPEN.swing)} delay={OPEN_MS * OPEN.swing} look={lockLook(design)} />
      ) : (
        <>
          <Animated.View style={{ ...fill, opacity: light }}>
            <Svg width={width} height={height}>
              <Defs>
                <RadialGradient id="lockLight" cx="50%" cy="42%" rx="85%" ry="60%">
                  <Stop offset="0" stopColor="#FFF6D6" stopOpacity={0.98} />
                  <Stop offset="0.45" stopColor="#F6DC8A" stopOpacity={0.85} />
                  <Stop offset="1" stopColor="#D9A93A" stopOpacity={0.55} />
                </RadialGradient>
              </Defs>
              <Rect width={width} height={height} fill="url(#lockLight)" />
            </Svg>
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: width / 2 - reach, top: height * 0.42 - reach, width: reach * 2, height: reach * 2, opacity: rays, transform: [{ rotate: sweep }] }}>
            <Svg width={reach * 2} height={reach * 2} viewBox="-100 -100 200 200">
              {Array.from({ length: 12 }, (_, i) => (
                <Path key={i} d="M0 0L-7 -100L7 -100Z" fill="#FFFFFF" fillOpacity={i % 2 ? 0.2 : 0.34} transform={`rotate(${i * 30})`} />
              ))}
            </Svg>
          </Animated.View>
        </>
      )}
      {SPARKS.map((k, i) => {
        const at = [0, OPEN.swing + k.wait, Math.min(0.99, OPEN.swing + k.wait + 0.3), 1];
        const far = Math.min(width, height) * k.far;
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: width / 2 - k.size / 2,
              top: height * 0.42 - k.size / 2,
              opacity: open.interpolate({ inputRange: [0, at[1]!, at[1]! + 0.04, at[2]! - 0.08, at[2]!, 1], outputRange: [0, 0, 1, 1, 0, 0] }),
              transform: [
                { translateX: open.interpolate({ inputRange: at, outputRange: [0, 0, Math.cos(k.angle) * far, Math.cos(k.angle) * far], easing: Easing.out(Easing.quad) }) },
                { translateY: open.interpolate({ inputRange: at, outputRange: [0, 0, Math.sin(k.angle) * far, Math.sin(k.angle) * far], easing: Easing.out(Easing.quad) }) },
                { scale: open.interpolate({ inputRange: at, outputRange: [0.2, 0.2, 1, 1] }) },
                { rotate: open.interpolate({ inputRange: at, outputRange: ['0deg', '0deg', k.turn, k.turn] }) },
              ],
            }}
          >
            <Svg width={k.size} height={k.size} viewBox="-10 -10 20 20">
              <Path d="M0 -10Q1.6 -1.6 10 0Q1.6 1.6 0 10Q-1.6 1.6 -10 0Q-1.6 -1.6 0 -10Z" fill={i % 3 ? '#F2B63A' : '#FFFFFF'} stroke="#9A6E14" strokeWidth={0.9} />
            </Svg>
          </Animated.View>
        );
      })}
      {COINS.map((k, i) => {
        const from = OPEN.swing + 0.03 + k.wait;
        const steps = 8;
        const ts = Array.from({ length: steps + 1 }, (_, j) => from + ((0.995 - from) * j) / steps);
        // A thrown coin: steady sideways, up then down faster and faster.
        const ys = ts.map((_, j) => {
          const u = j / steps;
          return (-4 * k.up * u * (1 - u) * 1.6 + u * u * 0.75) * height;
        });
        return (
          <Animated.View
            key={`c${i}`}
            style={{
              position: 'absolute',
              left: width / 2 - k.size / 2,
              top: height * 0.44 - k.size / 2,
              opacity: open.interpolate({ inputRange: [0, from, from + 0.02, 0.96, 1], outputRange: [0, 0, 1, 1, 0] }),
              transform: [
                { translateX: open.interpolate({ inputRange: [0, from, 1], outputRange: [0, 0, k.dx * width] }) },
                { translateY: open.interpolate({ inputRange: [0, ...ts], outputRange: [0, ...ys] }) },
                { scaleX: open.interpolate({ inputRange: [0, ...ts], outputRange: [1, ...ts.map((_, j) => Math.max(0.12, Math.abs(Math.cos((j / steps) * Math.PI * k.flips))))] }) },
              ],
            }}
          >
            <Coin size={k.size} />
          </Animated.View>
        );
      })}
      <Animated.View style={{ ...fill, borderWidth: 16, borderColor: '#0E1712', opacity: frame }} />
      <Animated.View style={{ ...fill, margin: 16, borderWidth: 2, borderColor: '#D9A93A', opacity: frame }} />
    </View>
  );
}
