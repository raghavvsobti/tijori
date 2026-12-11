import { Animated, Easing, View } from 'react-native';
import { Text } from './text';
import { HAS_LOCK_FX, LeverImpact, VaultBurst } from './lock-fx';
import { lockLook } from '../lib/lock-look';
import { useTheme } from '../lib/theme';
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
  const circ = 2 * Math.PI * 40;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="lockDial" />
      </Defs>
      <Circle cx={50} cy={50} r={49} fill="url(#lockDial)" />
      <Circle cx={50} cy={50} r={49} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={0.8} />
      <Circle cx={50} cy={50} r={44.5} fill="#131416" />
      <Circle cx={50} cy={50} r={40} fill="none" stroke="#F3F0E6" strokeOpacity={0.75} strokeWidth={4} strokeDasharray={`0.7 ${(circ / 50 - 0.7).toFixed(3)}`} />
      <Path d={major} stroke="#F3F0E6" strokeWidth={1.6} strokeLinecap="round" />
      {Array.from({ length: 10 }, (_, i) => (
        <G key={i} rotation={i * 36} origin="50, 50">
          <SvgText x={50} y={21.5} fontSize={6.2} fontWeight="700" fill="#F3F0E6" textAnchor="middle">
            {i * 10}
          </SvgText>
        </G>
      ))}
      <Circle cx={50} cy={50} r={22.5} fill="#2A2C2F" />
      <Circle cx={50} cy={50} r={19} fill="url(#lockDial)" />
      <Circle cx={50} cy={50} r={19} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.8} />
      <Rect x={48.4} y={33} width={3.2} height={13} rx={1.6} fill="#6B4A0C" fillOpacity={0.8} />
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
          <Circle cx={50} cy={6.5} r={5.6} fill="url(#lockWheel)" />
          <Circle cx={50} cy={6.5} r={5.6} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.7} />
          <Circle cx={48.4} cy={4.8} r={1.5} fill="#FFFFFF" fillOpacity={0.6} />
        </G>
      ))}
      <Circle cx={50} cy={50} r={34} fill="none" stroke="#5A3F08" strokeWidth={8.4} />
      <Circle cx={50} cy={50} r={34} fill="none" stroke="url(#lockWheel)" strokeWidth={7} />
      <Circle cx={50} cy={50} r={36.4} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
      <Circle cx={50} cy={50} r={13} fill="url(#lockWheel)" />
      <Circle cx={50} cy={50} r={13} fill="none" stroke="#5A3F08" strokeOpacity={0.6} strokeWidth={0.8} />
      <Circle cx={50} cy={50} r={6} fill="#1B1D1F" />
      <Circle cx={50} cy={50} r={2.4} fill="#D9A93A" />
    </Svg>
  );
}

/** One locking rod: round brass bar, lit along the top, with a square head at its far end. */
function Rod({ length, thick, flip, upright }: { length: number; thick: number; /** Head on the right. */ flip?: boolean; /** Runs down, head at the bottom. */ upright?: boolean }) {
  const w = upright ? thick : length;
  const h = upright ? length : thick;
  const head = thick + 8;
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
      </Defs>
      <Rect x={0} y={0} width={w} height={h} rx={thick / 2 - 2} fill={`url(#${upright ? 'lockRodV' : 'lockRodH'})`} stroke="#4A3206" strokeWidth={0.8} />
      {upright ? (
        <Rect x={-4} y={h - head} width={head} height={head} rx={3} fill="#C99A2E" stroke="#4A3206" strokeWidth={1} />
      ) : (
        <Rect x={flip ? w - head : 0} y={-4} width={head} height={head} rx={3} fill="#C99A2E" stroke="#4A3206" strokeWidth={1} />
      )}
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

/** Where the dial and the wheel sit on a door of this size. */
export function doorLayout(width: number, height: number) {
  const dial = Math.round(Math.min(width * 0.5, 230));
  const wheel = Math.round(Math.min(width * 0.58, 260));
  return { cx: width / 2, dial, dialY: height * 0.31, wheel, wheelY: height * 0.6 };
}

/**
 * The door's hardware, shown only while it opens: the small mark grows into a numbered dial with a vault wheel under it,
 * the dial turns one way then back, the wheel spins and the caller swings the door. `open` runs 0 to 1.
 */
export function DoorHardware({ open, width, height, ink }: { open: Animated.Value; width: number; height: number; ink: string }) {
  const { design } = useTheme();
  const { cx, dial, dialY, wheel, wheelY } = doorLayout(width, height);
  const show = open.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [0, 1, 1] });
  const grow = open.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [0.4, 1, 1], easing: Easing.out(Easing.back(1.4)) });
  const turn = open.interpolate({ inputRange: [0, OPEN.zoom, OPEN.turnA, OPEN.turnB, OPEN.turnC, 1], outputRange: ['0deg', '0deg', '215deg', '70deg', '128deg', '128deg'], easing: Easing.inOut(Easing.quad) });
  // the rods that hold the door shut slide back towards the wheel as it spins
  const draw = open.interpolate({ inputRange: [0, OPEN.turnB + 0.02, OPEN.lever, 1], outputRange: [0, 0, 1, 1], easing: Easing.inOut(Easing.cubic) });
  const rod = 16;
  const reach = { left: cx - wheel / 2 + 14 - 34, right: width - 58 - (cx + wheel / 2 - 14), down: height - 46 - (wheelY + wheel / 2 - 14) };
  const stops = [OPEN.turnA, OPEN.turnB, OPEN.turnC];
  const spin = open.interpolate({ inputRange: [0, OPEN.turnB, OPEN.lever, 1], outputRange: ['0deg', '0deg', '-432deg', '-432deg'], easing: Easing.inOut(Easing.cubic) });
  const at = (x: number, y: number, size: number) => ({ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }) as const;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: show, transformOrigin: `${cx}px ${dialY}px`, transform: [{ scale: grow }] }}>
      <View style={at(cx + 5, dialY + 9, dial * 1.22)}>
        <Shadow size={dial * 1.22} />
      </View>
      <View style={at(cx + 5, wheelY + 10, wheel * 1.12)}>
        <Shadow size={wheel * 1.12} />
      </View>
      {/* the mark above the dial that the numbers turn past */}
      <View
        style={{
          position: 'absolute',
          left: cx - 7,
          top: dialY - dial / 2 - 18,
          width: 0,
          height: 0,
          borderLeftWidth: 7,
          borderRightWidth: 7,
          borderTopWidth: 12,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: ink,
        }}
      />
      {/* three lamps: one lights as each number of the combination lands, then all go green */}
      <View
        style={{
          position: 'absolute',
          left: cx - 36,
          top: dialY - dial / 2 - 44,
          width: 72,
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
        {stops.map((t, i) => (
          <View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#3A2C10' }}>
            <Animated.View
              style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#F2B63A', opacity: open.interpolate({ inputRange: [0, t - 0.015, t, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 1, 1, 0, 0] }) }}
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
                opacity: open.interpolate({ inputRange: [0, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 0.35, 0.35] }),
              }}
            />
            <Animated.View
              style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#5BE38A', opacity: open.interpolate({ inputRange: [0, OPEN.turnC + 0.02, OPEN.turnC + 0.04, 1], outputRange: [0, 0, 1, 1] }) }}
            />
          </View>
        ))}
      </View>
      {/* locking rods: left to the hinge side, right to the bolts, down to the sill */}
      {reach.left > 20 ? (
        <Animated.View style={{ position: 'absolute', left: 34, top: wheelY - rod / 2, width: reach.left, height: rod, transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [0, 30] }) }] }}>
          <Rod length={reach.left} thick={rod} />
        </Animated.View>
      ) : null}
      {reach.right > 20 ? (
        <Animated.View style={{ position: 'absolute', left: cx + wheel / 2 - 14, top: wheelY - rod / 2, width: reach.right, height: rod, transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }) }] }}>
          <Rod length={reach.right} thick={rod} flip />
        </Animated.View>
      ) : null}
      {reach.down > 20 ? (
        <Animated.View style={{ position: 'absolute', left: cx - rod / 2, top: wheelY + wheel / 2 - 14, width: rod, height: reach.down, transform: [{ translateY: draw.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }) }] }}>
          <Rod length={reach.down} thick={rod} upright />
        </Animated.View>
      ) : null}
      <Animated.View style={{ ...at(cx, dialY, dial), transform: [{ rotate: turn }] }}>
        <Dial size={dial} />
      </Animated.View>
      <Animated.View style={{ ...at(cx, wheelY, wheel), transform: [{ rotate: spin }] }}>
        <Wheel size={wheel} />
      </Animated.View>
      {HAS_LOCK_FX ? <LeverImpact width={width} height={height} cx={cx} cy={wheelY} r={wheel / 2} ms={520} delay={OPEN_MS * OPEN.lever} color={lockLook(design).seam} /> : null}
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
      <Rect x={w - 4} y={8} width={18} height={h - 16} rx={3} fill="#A87C1E" />
      <Circle cx={w + 7} cy={18} r={2.4} fill="#5A3F08" />
      <Circle cx={w + 7} cy={h - 18} r={2.4} fill="#5A3F08" />
      <Rect x={0} y={0} width={w} height={h} rx={w / 2 - 1} fill="url(#lockHinge)" />
      <Rect x={0} y={h / 2 - 1.5} width={w} height={3} fill="#2A1C04" fillOpacity={0.7} />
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
    <View key={`${left}-${top}`} style={{ position: 'absolute', left: left - 6, top: top - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: '#D9A93A', borderWidth: 1, borderColor: '#6B4A0C' }} />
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
      {/* the maker's plate */}
      <View
        style={{
          position: 'absolute',
          top: Math.max(54, height * 0.085),
          left: width / 2 - 66,
          width: 132,
          height: 30,
          borderRadius: 5,
          backgroundColor: '#D9A93A',
          borderWidth: 1,
          borderColor: '#6B4A0C',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 7,
        }}
      >
        <View style={{ position: 'absolute', top: 1, left: 1, right: 1, height: 11, borderRadius: 4, backgroundColor: '#FFF3C4', opacity: 0.55 }} />
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#6B4A0C' }} />
        <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 4, color: '#4A3206', marginLeft: 4 }}>TIJORI</Text>
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#6B4A0C' }} />
      </View>
      {[0.2, 0.8].map((f) => (
        <View key={f} style={{ position: 'absolute', left: 0, top: height * f - hingeH / 2 }}>
          <Hinge h={hingeH} />
        </View>
      ))}
      {[0.16, 0.62, 0.84].map((f) => (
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
