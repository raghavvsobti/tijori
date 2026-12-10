import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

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
    return `M${50 + Math.sin(a) * 34} ${50 - Math.cos(a) * 34}L${50 + Math.sin(a) * 42.5} ${50 - Math.cos(a) * 42.5}`;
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
      <Circle cx={50} cy={50} r={25} fill="#2A2C2F" />
      <Circle cx={50} cy={50} r={21} fill="url(#lockDial)" />
      <Circle cx={50} cy={50} r={21} fill="none" stroke="#5A3F08" strokeOpacity={0.55} strokeWidth={0.8} />
      <Rect x={48.4} y={31} width={3.2} height={15} rx={1.6} fill="#6B4A0C" fillOpacity={0.8} />
      <Circle cx={50} cy={50} r={11} fill="none" stroke="#6B4A0C" strokeOpacity={0.3} strokeWidth={1} />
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
