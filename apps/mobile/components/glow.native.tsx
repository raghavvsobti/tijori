import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { BlurMask, Canvas, Circle, Group, LinearGradient, Path, RoundedRect, vec } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import type { Decor } from '../lib/theme';

/** Same spots every time, so the pattern does not jump between renders. */
function spots(n: number, seed: number) {
  let x = seed;
  const r = () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
  return Array.from({ length: n }, () => ({ x: r(), y: r(), s: r() }));
}
const SNOW = spots(18, 7);
const STARS_A = spots(9, 11);
const STARS_B = spots(9, 23);

const star = (cx: number, cy: number, r: number) => {
  const k = r * 0.28;
  return `M${cx} ${cy - r}L${cx + k} ${cy - k}L${cx + r} ${cy}L${cx + k} ${cy + k}L${cx} ${cy + r}L${cx - k} ${cy + k}L${cx - r} ${cy}L${cx - k} ${cy - k}Z`;
};

/** Festival layer over the hero: snow falls, sparkles and stars twinkle. One shared clock drives all of it. */
function DecorLayer({ decor, width, height, active }: { decor: Decor; width: number; height: number; active: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!active || decor === 'none') {
      cancelAnimation(t);
      return;
    }
    t.value = 0;
    t.value =
      decor === 'snow'
        ? withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false)
        : withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }), -1, true);
    return () => cancelAnimation(t);
  }, [active, decor, t]);
  const fall = useDerivedValue(() => [{ translateY: t.value * height }]);
  const blinkA = useDerivedValue(() => 0.25 + 0.75 * t.value);
  const blinkB = useDerivedValue(() => 1 - 0.75 * t.value);
  if (decor === 'none') return null;
  if (decor === 'snow') {
    const flakes = (dy: number) => SNOW.map((f, i) => <Circle key={i} cx={f.x * width} cy={f.y * height + dy} r={1.4 + f.s * 2.4} color={`rgba(255,255,255,${0.45 + f.s * 0.45})`} />);
    return (
      <Group transform={fall}>
        {flakes(0)}
        {flakes(-height)}
      </Group>
    );
  }
  const color = decor === 'sparkle' ? '#FFE08A' : '#FFFFFF';
  const draw = (list: typeof STARS_A) => list.map((f, i) => <Path key={i} path={star(f.x * width, f.y * height, 2.5 + f.s * (decor === 'sparkle' ? 5 : 3.5))} color={color} />);
  return (
    <>
      <Group opacity={blinkA}>
        {draw(STARS_A)}
        {decor === 'sparkle' ? <BlurMask blur={2} style="solid" /> : null}
      </Group>
      <Group opacity={blinkB}>{draw(STARS_B)}</Group>
    </>
  );
}

/** Skia art for the Modern design, on the phone. glow.tsx is the web and test stand-in. */

/** A gradient card face with two soft lights drifting across it. `active` false parks them (a screen out of view costs nothing). */
export function HeroGlow({ width, height, colors, radius, active = true, decor = 'none' }: { width: number; height: number; colors: [string, string, string]; radius: number; active?: boolean; decor?: Decor }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(t);
      return;
    }
    t.value = withRepeat(withTiming(1, { duration: 7000, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }), -1, true);
    return () => cancelAnimation(t);
  }, [active, t]);
  const ax = useDerivedValue(() => width * (0.15 + 0.6 * t.value));
  const ay = useDerivedValue(() => height * (0.2 + 0.25 * t.value));
  const bx = useDerivedValue(() => width * (0.9 - 0.55 * t.value));
  const by = useDerivedValue(() => height * (0.95 - 0.3 * t.value));
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <RoundedRect x={0} y={0} width={width} height={height} r={radius}>
        <LinearGradient start={vec(0, 0)} end={vec(width, height)} colors={colors} />
      </RoundedRect>
      <Circle cx={ax} cy={ay} r={height * 0.55} color="rgba(255,255,255,0.16)">
        <BlurMask blur={38} style="normal" />
      </Circle>
      <Circle cx={bx} cy={by} r={height * 0.5} color="rgba(255,190,240,0.20)">
        <BlurMask blur={44} style="normal" />
      </Circle>
      <DecorLayer decor={decor} width={width} height={height} active={active} />
    </Canvas>
  );
}

/** Soft colour behind a screen's header. Drawn once, no motion. */
export function Backdrop({ width, colors }: { width: number; colors: [string, string, string] }) {
  if (width <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height: 280 }}>
      <Circle cx={width * 0.1} cy={30} r={140} color={colors[0]} opacity={0.18}>
        <BlurMask blur={70} style="normal" />
      </Circle>
      <Circle cx={width * 0.95} cy={60} r={120} color={colors[2]} opacity={0.14}>
        <BlurMask blur={70} style="normal" />
      </Circle>
    </Canvas>
  );
}
