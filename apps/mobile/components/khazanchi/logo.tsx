import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { LogoId } from '../../lib/khazanchi/config';

/** What Khazanchi is doing. The logo moves in a different way for each, so one look at the button tells you. */
export type LogoState = 'idle' | 'thinking' | 'speaking' | 'listening';

const NAVY = '#1F2430';
const GOLD = '#E0A526';
const LIGHT = '#F6D77A';
const DEEP = '#8A5A00';
const NATIVE = Platform.OS !== 'web';

/** How long one beat lasts in each state, in milliseconds. */
const BEAT: Record<LogoState, number> = { idle: 2600, thinking: 1500, speaking: 850, listening: 1300 };

/** A four-point spark around (cx, cy). */
const spark = (cx: number, cy: number, r: number): string => `M${cx},${cy - r} Q${cx},${cy} ${cx + r},${cy} Q${cx},${cy} ${cx},${cy + r} Q${cx},${cy} ${cx - r},${cy} Q${cx},${cy} ${cx},${cy - r} Z`;

/** A bar's height through one beat: low, high, low, shifted by `phase` so the bars do not move together. */
function wave(t: Animated.Value, phase: number, low = 0.35): Animated.AnimatedInterpolation<number> {
  const f = (x: number) => low + (1 - low) * (1 - Math.abs(2 * ((x + phase) % 1) - 1));
  const xs = [...new Set([0, (1.5 - phase) % 1, (1 - phase) % 1, 1].map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  return t.interpolate({ inputRange: xs, outputRange: xs.map((x) => (x === 1 ? f(0) : f(x))) });
}

interface Kit {
  /** Pixels for one unit of the 80-unit drawing. */
  k: number;
  size: number;
  state: LogoState;
  /** 0 to 1, once each beat. */
  t: Animated.Value;
  /** 0 to 1, once each full turn. Slow while idle, quick while thinking. */
  turn: Animated.Value;
  pulse: Animated.AnimatedInterpolation<number>;
}

function Layer({ size, children }: { size: number; children: ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" style={{ position: 'absolute', left: 0, top: 0 }}>
      {children}
    </Svg>
  );
}

function Moving({ kit, style, children }: { kit: Kit; style: object; children: ReactNode }) {
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: kit.size, height: kit.size }, style]}>{children}</Animated.View>;
}

function Bars({ kit, color = LIGHT, low }: { kit: Kit; color?: string; low?: number }) {
  const { k, state, t } = kit;
  const shape: [number, number][] = [
    [24, 22],
    [33, 34],
    [42, 28],
    [51, 18],
  ];
  return (
    <>
      {shape.map(([x, h], i) => (
        <Animated.View
          key={x}
          style={{
            position: 'absolute',
            left: (x + 0.5) * k,
            top: (40 - h / 2) * k,
            width: 5 * k,
            height: h * k,
            borderRadius: 2.5 * k,
            backgroundColor: color,
            transform: [{ scaleY: wave(t, i * 0.17, low ?? (state === 'idle' ? 0.55 : 0.35)) }],
          }}
        />
      ))}
    </>
  );
}

const TICKS = 'M40,6 L40,14 M40,66 L40,74 M6,40 L14,40 M66,40 L74,40 M16,16 L20,20 M60,60 L64,64 M64,16 L60,20 M20,60 L16,64';

function Ticks({ kit, far }: { kit: Kit; far?: boolean }) {
  const rotate = kit.turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Moving kit={kit} style={{ transform: [{ rotate }] }}>
      <Layer size={kit.size}>
        <G transform={far ? 'translate(40 40) scale(1.08) translate(-40 -40)' : undefined}>
          <Path d={TICKS} stroke={LIGHT} strokeWidth={3} strokeLinecap="round" fill="none" />
          <Path d="M40,6 L40,14" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" fill="none" />
        </G>
      </Layer>
    </Moving>
  );
}

function Spark({ kit, r = 11, color = LIGHT, cx = 40, cy = 40 }: { kit: Kit; r?: number; color?: string; cx?: number; cy?: number }) {
  // The spark grows around its own middle, so the moving layer is moved there first.
  const dx = (cx - 40) * kit.k;
  const dy = (cy - 40) * kit.k;
  return (
    <Moving kit={kit} style={{ transform: [{ translateX: dx }, { translateY: dy }, { scale: kit.pulse }] }}>
      <Layer size={kit.size}>
        <Path d={spark(40, 40, r)} fill={color} />
      </Layer>
    </Moving>
  );
}

function Combo(kit: Kit) {
  const talking = kit.state === 'speaking' || kit.state === 'listening';
  return (
    <>
      <Layer size={kit.size}>
        <Circle cx={40} cy={40} r={23} fill="none" stroke={GOLD} strokeWidth={3.5} />
      </Layer>
      <Ticks kit={kit} far />
      <View style={{ position: 'absolute', left: 0, top: 0, width: kit.size, height: kit.size, transform: [{ scale: 0.72 }] }}>
        {talking ? <Bars kit={kit} color={kit.state === 'listening' ? '#FFFFFF' : LIGHT} low={kit.state === 'listening' ? 0.55 : 0.3} /> : <Spark kit={kit} r={13} />}
      </View>
    </>
  );
}

function Dial(kit: Kit) {
  return (
    <>
      <Layer size={kit.size}>
        <Circle cx={40} cy={40} r={22} fill="none" stroke={GOLD} strokeWidth={4} />
      </Layer>
      <Ticks kit={kit} />
      <Spark kit={kit} />
    </>
  );
}

function Vault(kit: Kit) {
  const { k, state, t } = kit;
  const open = state === 'speaking' ? 0.14 : state === 'listening' ? 0.55 : 1;
  const breathe = state === 'idle' ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.9, 1] }) : open;
  const handle = kit.turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <>
      <Layer size={kit.size}>
        <Circle cx={40} cy={40} r={27} fill="none" stroke={DEEP} strokeWidth={3} />
      </Layer>
      <Spark kit={kit} r={14} />
      <Animated.View style={{ position: 'absolute', left: 16 * k, top: 16 * k, width: 48 * k, height: 48 * k, transformOrigin: 'left center', transform: [{ scaleX: breathe }] }}>
        <Svg width={48 * k} height={48 * k} viewBox="0 0 48 48" style={{ position: 'absolute' }}>
          <Circle cx={24} cy={24} r={24} fill={GOLD} />
        </Svg>
        <Animated.View style={{ width: 48 * k, height: 48 * k, transform: [{ rotate: handle }] }}>
          <Svg width={48 * k} height={48 * k} viewBox="0 0 48 48">
            <Circle cx={24} cy={24} r={7} fill="none" stroke={DEEP} strokeWidth={3} />
            <Path d="M24,10 L24,17 M24,31 L24,38 M10,24 L17,24 M31,24 L38,24" stroke={DEEP} strokeWidth={3} strokeLinecap="round" fill="none" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </>
  );
}

function Ring(kit: Kit) {
  return (
    <>
      <Layer size={kit.size}>
        <Circle cx={40} cy={40} r={26} fill="none" stroke={GOLD} strokeWidth={4} />
      </Layer>
      <Bars kit={kit} color={kit.state === 'listening' ? '#FFFFFF' : LIGHT} />
    </>
  );
}

function Keyhole(kit: Kit) {
  const rotate = kit.turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const talking = kit.state === 'speaking' || kit.state === 'listening';
  return (
    <>
      <Moving kit={kit} style={{ transform: [{ scale: talking ? kit.pulse : kit.t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.94, 1.04, 0.94] }) }] }}>
        <Layer size={kit.size}>
          <Circle cx={40} cy={34} r={9} fill={GOLD} />
          <Path d="M35,38 L30,56 L50,56 L45,38 Z" fill={GOLD} />
        </Layer>
      </Moving>
      <Moving kit={kit} style={{ transform: [{ rotate }] }}>
        <Layer size={kit.size}>
          <Circle cx={40} cy={10} r={5} fill={LIGHT} />
        </Layer>
      </Moving>
    </>
  );
}

function Coin(kit: Kit) {
  const { state, t } = kit;
  const flip = state === 'thinking' ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.08, 1] }) : state === 'idle' ? t.interpolate({ inputRange: [0, 0.55, 0.75, 0.95, 1], outputRange: [1, 1, 0.08, 1, 1] }) : 1;
  return (
    <>
      <Moving kit={kit} style={{ transform: [{ scaleX: flip }] }}>
        <Layer size={kit.size}>
          <Circle cx={40} cy={40} r={25} fill={GOLD} />
          <Circle cx={40} cy={40} r={19} fill="none" stroke={DEEP} strokeWidth={1.5} />
        </Layer>
      </Moving>
      {state === 'thinking' ? null : (
        <Moving kit={kit} style={{ transform: [{ scaleX: flip }] }}>
          <Spark kit={kit} r={11} color={NAVY} />
        </Moving>
      )}
    </>
  );
}

function Face(kit: Kit) {
  const { k, state, t } = kit;
  const blink = t.interpolate({ inputRange: [0, 0.88, 0.94, 1], outputRange: [1, 1, 0.1, 1] });
  const reach = state === 'thinking' ? 2.5 * k : state === 'idle' ? 1.6 * k : 0;
  const look = t.interpolate({ inputRange: [0, 0.25, 0.75, 1], outputRange: [0, reach, -reach, 0] });
  const talk = state === 'speaking' ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 1.6, 0.4] }) : state === 'listening' ? 1.3 : 1;
  const eye = (x: number) => (
    <Animated.View key={x} style={{ position: 'absolute', left: (x - 4.5) * k, top: 29.5 * k, width: 9 * k, height: 9 * k, borderRadius: 4.5 * k, backgroundColor: NAVY, transform: [{ translateX: look }, { scaleY: blink }] }} />
  );
  return (
    <>
      <Layer size={kit.size}>
        <Rect x={18} y={18} width={44} height={40} rx={9} fill={GOLD} />
        <Rect x={24} y={58} width={8} height={5} fill={DEEP} />
        <Rect x={48} y={58} width={8} height={5} fill={DEEP} />
      </Layer>
      {eye(31)}
      {eye(49)}
      <Animated.View style={{ position: 'absolute', left: 33 * k, top: 45 * k, width: 14 * k, height: 4 * k, borderRadius: 2 * k, backgroundColor: NAVY, transform: [{ scaleY: talk }] }} />
    </>
  );
}

function Beads(kit: Kit) {
  const { k, state, t } = kit;
  const rows: [number, number, string, number][] = [
    [24, 26, LIGHT, 0],
    [36, 26, GOLD, 0],
    [28, 40, GOLD, 0.3],
    [22, 54, LIGHT, 0.6],
    [34, 54, GOLD, 0.6],
  ];
  return (
    <>
      <Layer size={kit.size}>
        <Path d="M16,26 L64,26 M16,40 L64,40 M16,54 L64,54" stroke={DEEP} strokeWidth={2} strokeLinecap="round" fill="none" />
      </Layer>
      {rows.map(([x, y, color, phase], i) => {
        const slide = Animated.multiply(wave(t, phase, 0), (state === 'thinking' ? 18 : 6) * k);
        return <Animated.View key={i} style={{ position: 'absolute', left: (x - 5.5) * k, top: (y - 5.5) * k, width: 11 * k, height: 11 * k, borderRadius: 5.5 * k, backgroundColor: color, transform: [{ translateX: slide }] }} />;
      })}
    </>
  );
}

function Stack(kit: Kit) {
  const { k, state, t } = kit;
  const drop = state === 'thinking' ? t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [-18 * k, 0, 0] }) : state === 'idle' ? t.interpolate({ inputRange: [0, 0.5, 0.7, 0.9, 1], outputRange: [0, 0, -9 * k, 0, 0] }) : 0;
  const fade = state === 'thinking' ? t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }) : 1;
  return (
    <>
      <Layer size={kit.size}>
        <Ellipse cx={40} cy={58} rx={18} ry={6} fill={DEEP} />
        <Ellipse cx={40} cy={54} rx={18} ry={6} fill={GOLD} />
        <Ellipse cx={40} cy={46} rx={18} ry={6} fill={DEEP} />
        <Ellipse cx={40} cy={42} rx={18} ry={6} fill={GOLD} />
      </Layer>
      <Moving kit={kit} style={{ opacity: fade, transform: [{ translateY: drop }] }}>
        <Layer size={kit.size}>
          <Ellipse cx={40} cy={34} rx={18} ry={6} fill={DEEP} />
          <Ellipse cx={40} cy={30} rx={18} ry={6} fill={LIGHT} />
        </Layer>
      </Moving>
      <Spark kit={kit} r={7} cx={62} cy={19} />
    </>
  );
}

const DRAW: Record<LogoId, (kit: Kit) => ReactNode> = { combo: Combo, dial: Dial, vault: Vault, ring: Ring, keyhole: Keyhole, coin: Coin, face: Face, beads: Beads, stack: Stack };

/** The dial clicks from mark to mark like a safe's. The others turn smoothly. */
const STEPPED: LogoId[] = ['combo', 'dial'];
/** Eight clicks to a full turn, each a quick move and a short rest. */
const clicks = (x: number): number => {
  const step = Math.floor(x * 8);
  return (step + Math.min(1, (x * 8 - step) / 0.45)) / 8;
};

/** True when the person turned motion off on their phone. */
export function useCalm(): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => live && setCalm(on))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return calm;
}

/**
 * Khazanchi's mark: a navy badge with a gold drawing that moves by state.
 * `still` draws one frame with no motion, for lists of logos and for people who turned motion off.
 */
export function KhazanchiLogo({ id, size, state = 'idle', still = false }: { id: LogoId; size: number; state?: LogoState; still?: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const calm = useCalm();
  const frozen = still || calm;
  useEffect(() => {
    t.setValue(frozen ? 0.25 : 0);
    turn.setValue(0);
    if (frozen) return;
    const beat = Animated.loop(Animated.timing(t, { toValue: 1, duration: BEAT[state], easing: Easing.linear, useNativeDriver: NATIVE }));
    const spin =
      state === 'idle' || state === 'thinking' ? Animated.loop(Animated.timing(turn, { toValue: 1, duration: state === 'idle' ? 12000 : 4000, easing: STEPPED.includes(id) ? clicks : Easing.linear, useNativeDriver: NATIVE })) : null;
    beat.start();
    spin?.start();
    return () => {
      beat.stop();
      spin?.stop();
    };
  }, [state, frozen, id, t, turn]);
  const pulse = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.78, 1.08, 0.78] });
  const kit: Kit = { k: size / 80, size, state, t, turn, pulse };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: NAVY, overflow: 'hidden' }}>
      {DRAW[id](kit)}
    </View>
  );
}
