import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

/** Where each part of the door opening happens, as shares of the whole effect (0 to 1). */
export const OPEN = { zoom: 0.12, turnA: 0.3, turnB: 0.46, lever: 0.55, swing: 0.56 } as const;
/** How long the whole opening takes. The unlock sound is cut to the same length. */
export const OPEN_MS = 1500;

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
    </Svg>
  );
}

/** The lever: a hub with an arm hanging down. Its box is centred on the hub, so turning the box turns the arm about the hub. */
function Lever({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Brass id="lockLever" />
        <LinearGradient id="lockArm" x1="0" y1="0" x2="1" y2="0">
          {BRASS.map((c, i) => (
            <Stop key={i} offset={i / (BRASS.length - 1)} stopColor={c} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect x={44} y={50} width={12} height={46} rx={6} fill="url(#lockArm)" />
      <Rect x={44} y={50} width={12} height={46} rx={6} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={0.8} />
      <Circle cx={50} cy={50} r={15} fill="url(#lockLever)" />
      <Circle cx={50} cy={50} r={15} fill="none" stroke="#5A3F08" strokeOpacity={0.5} strokeWidth={0.8} />
      <Circle cx={50} cy={50} r={5} fill="#1B1D1F" />
    </Svg>
  );
}

/**
 * The door's hardware, shown only while it opens: the small mark grows into a full dial and lever, the dial turns one way then back,
 * the lever drops, and then the caller swings the door. `open` runs 0 to 1.
 */
export function DoorHardware({ open, width, cy, ink }: { open: Animated.Value; width: number; cy: number; ink: string }) {
  const dial = Math.round(width * 0.5);
  const lever = Math.round(width * 0.4);
  const dialX = width * 0.4;
  const leverX = width * 0.82;
  const show = open.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [0, 1, 1] });
  const grow = open.interpolate({ inputRange: [0, OPEN.zoom, 1], outputRange: [0.4, 1, 1], easing: Easing.out(Easing.cubic) });
  const turn = open.interpolate({ inputRange: [0, OPEN.zoom, OPEN.turnA, OPEN.turnB, 1], outputRange: ['0deg', '0deg', '215deg', '70deg', '70deg'], easing: Easing.inOut(Easing.quad) });
  const drop = open.interpolate({ inputRange: [0, OPEN.turnB, OPEN.lever, 1], outputRange: ['0deg', '0deg', '-68deg', '-68deg'], easing: Easing.out(Easing.back(2)) });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: cy - width / 2, width, height: width, opacity: show, transform: [{ scale: grow }] }}>
      {/* the mark above the dial that the numbers turn past */}
      <View
        style={{
          position: 'absolute',
          left: dialX - 7,
          top: width / 2 - dial / 2 - 20,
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
      <Animated.View style={{ position: 'absolute', left: dialX - dial / 2, top: width / 2 - dial / 2, width: dial, height: dial, transform: [{ rotate: turn }] }}>
        <Dial size={dial} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', left: leverX - lever / 2, top: width / 2 - lever / 2, width: lever, height: lever, transform: [{ rotate: drop }] }}>
        <Lever size={lever} />
      </Animated.View>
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

/** What shows behind the opening door: the safe's dark frame round the app, warm light with slow rays from the middle, and sparkles flying out. All of it fades as the door clears. */
export function SafeInside({ open, width, height }: { open: Animated.Value; width: number; height: number }) {
  const light = open.interpolate({ inputRange: [0, OPEN.swing, OPEN.swing + 0.12, 1], outputRange: [0, 1, 0.85, 0] });
  const frame = open.interpolate({ inputRange: [0, OPEN.swing + 0.2, 1], outputRange: [1, 1, 0] });
  const rays = open.interpolate({ inputRange: [0, OPEN.swing, OPEN.swing + 0.14, 1], outputRange: [0, 0, 1, 0] });
  const sweep = open.interpolate({ inputRange: [0, OPEN.swing, 1], outputRange: ['0deg', '0deg', '38deg'] });
  const reach = Math.hypot(width, height) * 0.75;
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <View pointerEvents="none" style={fill}>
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
      <Animated.View style={{ ...fill, borderWidth: 16, borderColor: '#0E1712', opacity: frame }} />
      <Animated.View style={{ ...fill, margin: 16, borderWidth: 2, borderColor: '#D9A93A', opacity: frame }} />
    </View>
  );
}
