import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { BlurMask, Canvas, Circle, FractalNoise, Group, LinearGradient, Path, RadialGradient, Rect, Skia, vec } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

/** Skia drawing for the lock screen and the door opening, on the phone. The web build and tests use lock-fx.tsx, which draws nothing. */
export const HAS_LOCK_FX = true;

const RM = ReduceMotion.System;
const hex = (c: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback);
const rgba = (c: string, a: number): string => `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`;
/** The same "random" numbers every time, so the effect looks the same on every unlock. */
const rnd = (i: number, n: number): number => (((Math.sin((i + 1) * 12.9898 * n) * 43758.5453) % 1) + 1) % 1;

/**
 * The door's metal: fine sideways brushing, light pooling at the top left, a darker foot, and a band of light that crosses
 * it every few seconds while it stands locked. Sits over the wall colour and under the text.
 */
export function DoorSteel({ width, height, ink, idle }: { width: number; height: number; ink: string; /** False while the door opens: the idle light stops. */ idle: boolean }) {
  const sweep = useSharedValue(0);
  useEffect(() => {
    if (!idle) {
      cancelAnimation(sweep);
      return;
    }
    sweep.value = 0;
    sweep.value = withRepeat(withSequence(withDelay(1400, withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.quad), reduceMotion: RM })), withDelay(3600, withTiming(0, { duration: 0, reduceMotion: RM }))), -1);
    return () => cancelAnimation(sweep);
  }, [idle, sweep]);
  const band = Math.max(90, width * 0.42);
  const move = useDerivedValue(() => [{ translateX: -band * 1.6 + sweep.value * (width + band * 3.2) }, { skewX: -0.32 }]);
  if (width <= 0 || height <= 0) return null;
  const i = hex(ink, '#F3EBDD');
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      {/* brushed metal: noise stretched sideways into fine lines */}
      <Rect x={0} y={0} width={width} height={height} blendMode="softLight" opacity={0.5}>
        <FractalNoise freqX={0.004} freqY={0.85} octaves={3} />
      </Rect>
      <Rect x={0} y={0} width={width} height={height} blendMode="softLight" opacity={0.14}>
        <FractalNoise freqX={0.9} freqY={0.9} octaves={2} />
      </Rect>
      <Rect x={0} y={0} width={width} height={height}>
        <RadialGradient c={vec(width * 0.22, height * 0.12)} r={Math.max(width, height) * 0.8} colors={[rgba(i, 0.16), rgba(i, 0.03), 'rgba(0,0,0,0)']} positions={[0, 0.5, 1]} />
      </Rect>
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient start={vec(0, height * 0.55)} end={vec(0, height)} colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.34)']} />
      </Rect>
      <Group transform={move}>
        <Rect x={0} y={-40} width={band} height={height + 80}>
          <LinearGradient start={vec(0, 0)} end={vec(band, 0)} colors={[rgba(i, 0), rgba(i, 0.1), rgba(i, 0.02), rgba(i, 0.07), rgba(i, 0)]} positions={[0, 0.4, 0.55, 0.7, 1]} />
        </Rect>
      </Group>
    </Canvas>
  );
}

/** Light leaking round the door just before it swings: a hot line down the opening edge with a wide soft glow. Fade it in from outside. */
export function SeamLight({ width, height }: { width: number; height: number }) {
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Rect x={width - 70} y={0} width={70} height={height}>
        <LinearGradient start={vec(width - 70, 0)} end={vec(width, 0)} colors={['rgba(255,214,120,0)', 'rgba(255,214,120,0.34)']} />
      </Rect>
      <Rect x={width - 5} y={10} width={5} height={height - 20} color="#FFE9A8">
        <BlurMask blur={9} style="normal" />
      </Rect>
      <Rect x={width - 2} y={0} width={2} height={height} color="#FFFBEA" />
      <Rect x={0} y={height - 3} width={width} height={3} color="rgba(255,233,168,0.5)">
        <BlurMask blur={7} style="normal" />
      </Rect>
    </Canvas>
  );
}

const RAYS = Array.from({ length: 16 }, (_, i) => ({ angle: (i / 16) * Math.PI * 2 + rnd(i, 1) * 0.3, half: 0.03 + rnd(i, 2) * 0.07 }));
const MOTES = Array.from({ length: 44 }, (_, i) => ({ angle: rnd(i, 4) * Math.PI * 2, far: 0.12 + rnd(i, 5) * 0.62, size: 1.2 + rnd(i, 6) * 3.2, wait: rnd(i, 7) * 0.22, drift: 0.04 + rnd(i, 8) * 0.1, blink: 3 + rnd(i, 9) * 6 }));

function Mote({ i, t, cx, cy, reach }: { i: number; t: SharedValue<number>; cx: number; cy: number; reach: number }) {
  const m = MOTES[i]!;
  // u runs 0 to 1 over this mote's own life
  const pos = useDerivedValue(() => {
    const u = Math.max(0, Math.min(1, (t.value - m.wait) / (1 - m.wait)));
    const e = 1 - Math.pow(1 - u, 3);
    return [{ translateX: cx + Math.cos(m.angle) * reach * m.far * e }, { translateY: cy + Math.sin(m.angle) * reach * m.far * e - reach * m.drift * u }];
  });
  const fade = useDerivedValue(() => {
    const u = Math.max(0, Math.min(1, (t.value - m.wait) / (1 - m.wait)));
    return Math.sin(u * Math.PI) * (0.55 + 0.45 * Math.sin(u * m.blink * Math.PI));
  });
  return (
    <Group transform={pos} opacity={fade}>
      <Circle cx={0} cy={0} r={m.size * 2.6} color="rgba(255,226,150,0.35)">
        <BlurMask blur={m.size * 2} style="normal" />
      </Circle>
      <Circle cx={0} cy={0} r={m.size} color="#FFF8DC" />
    </Group>
  );
}

/**
 * What pours out of the safe as the door swings: a bloom of warm light, soft rays that turn slowly, one ring of light
 * racing outwards, and gold dust drifting up. Runs once on its own clock for `ms`, starting `delay` ms after it mounts.
 */
export function VaultBurst({ width, height, ms, delay }: { width: number; height: number; ms: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withDelay(delay, withTiming(1, { duration: ms, easing: Easing.linear, reduceMotion: RM }));
    return () => cancelAnimation(t);
  }, [t, ms, delay]);
  const cx = width / 2;
  const cy = height * 0.42;
  const reach = Math.hypot(width, height) * 0.8;
  const rays = useMemo(
    () =>
      Skia.Path.MakeFromSVGString(
        RAYS.map(
          (r) => `M 0 0 L ${(Math.cos(r.angle - r.half) * reach).toFixed(1)} ${(Math.sin(r.angle - r.half) * reach).toFixed(1)} L ${(Math.cos(r.angle + r.half) * reach).toFixed(1)} ${(Math.sin(r.angle + r.half) * reach).toFixed(1)} Z`,
        ).join(' '),
      ),
    [reach],
  );
  // light: floods in fast, holds, then lets the app show through
  const flood = useDerivedValue(() => (t.value < 0.12 ? t.value / 0.12 : Math.max(0, 1 - (t.value - 0.12) / 0.88)));
  const bloomR = useDerivedValue(() => reach * (0.25 + 0.75 * (1 - Math.pow(1 - Math.min(1, t.value * 1.6), 3))));
  const rayTurn = useDerivedValue(() => [{ translateX: cx }, { translateY: cy }, { rotate: t.value * 0.7 }]);
  const rayFade = useDerivedValue(() => Math.sin(Math.min(1, t.value * 1.15) * Math.PI) * 0.8);
  const ringR = useDerivedValue(() => reach * 0.9 * (1 - Math.pow(1 - Math.min(1, t.value * 1.9), 2)));
  const ringFade = useDerivedValue(() => Math.max(0, 1 - t.value * 1.9) * 0.9);
  const ringW = useDerivedValue(() => 3 + 22 * Math.min(1, t.value * 1.9));
  if (width <= 0 || height <= 0 || !rays) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group opacity={flood}>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient c={vec(cx, cy)} r={reach} colors={['rgba(255,250,228,1)', 'rgba(250,224,150,0.92)', 'rgba(217,169,58,0.6)', 'rgba(120,84,14,0.35)']} positions={[0, 0.3, 0.7, 1]} />
        </Rect>
      </Group>
      <Group opacity={rayFade} blendMode="plus">
        <Group transform={rayTurn}>
          <Path path={rays} color="rgba(255,244,205,0.5)">
            <BlurMask blur={14} style="normal" />
          </Path>
        </Group>
      </Group>
      <Group opacity={flood} blendMode="plus">
        <Circle cx={cx} cy={cy} r={bloomR}>
          <RadialGradient c={vec(cx, cy)} r={reach} colors={['rgba(255,255,255,0.95)', 'rgba(255,236,170,0.4)', 'rgba(255,236,170,0)']} positions={[0, 0.22, 0.6]} />
        </Circle>
      </Group>
      <Circle cx={cx} cy={cy} r={ringR} style="stroke" strokeWidth={ringW} color="rgba(255,248,220,0.85)" opacity={ringFade}>
        <BlurMask blur={10} style="normal" />
      </Circle>
      {MOTES.map((_, i) => (
        <Mote key={i} i={i} t={t} cx={cx} cy={cy} reach={Math.min(width, height)} />
      ))}
    </Canvas>
  );
}

const DUST = Array.from({ length: 26 }, (_, i) => ({ x: rnd(i, 11), fall: 0.05 + rnd(i, 12) * 0.16, size: 1 + rnd(i, 13) * 2.4, wait: rnd(i, 14) * 0.25, side: rnd(i, 15) * 14 - 7 }));

function Dust({ i, t, width, height }: { i: number; t: SharedValue<number>; width: number; height: number }) {
  const d = DUST[i]!;
  const pos = useDerivedValue(() => {
    const u = Math.max(0, Math.min(1, (t.value - d.wait) / (1 - d.wait)));
    return [{ translateX: d.x * width + d.side * u }, { translateY: 26 + u * u * height * d.fall }];
  });
  const fade = useDerivedValue(() => {
    const u = Math.max(0, Math.min(1, (t.value - d.wait) / (1 - d.wait)));
    return u <= 0 ? 0 : (1 - u) * 0.7;
  });
  return (
    <Group transform={pos} opacity={fade}>
      <Circle cx={0} cy={0} r={d.size} color="#F3E6C4" />
    </Group>
  );
}

/**
 * The lever dropping home: a ring of brass light jumps out from the wheel, the door flashes for an instant, and dust
 * shaken off the top of the frame drifts down. Runs once for `ms`, starting `delay` ms after it mounts.
 */
export function LeverImpact({ width, height, cx, cy, r, ms, delay }: { width: number; height: number; cx: number; cy: number; r: number; ms: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withDelay(delay, withTiming(1, { duration: ms, easing: Easing.out(Easing.quad), reduceMotion: RM }));
    return () => cancelAnimation(t);
  }, [t, ms, delay]);
  const ringR = useDerivedValue(() => r * (0.9 + t.value * 1.5));
  const ringW = useDerivedValue(() => 10 * (1 - t.value) + 1);
  const ringFade = useDerivedValue(() => (t.value <= 0 ? 0 : (1 - t.value) * 0.9));
  const flash = useDerivedValue(() => (t.value <= 0 ? 0 : Math.max(0, 1 - t.value * 4) * 0.16));
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Rect x={0} y={0} width={width} height={height} color="#FFF6D6" opacity={flash} />
      <Circle cx={cx} cy={cy} r={ringR} style="stroke" strokeWidth={ringW} color="#FFE9A8" opacity={ringFade}>
        <BlurMask blur={5} style="normal" />
      </Circle>
      {DUST.map((_, i) => (
        <Dust key={i} i={i} t={t} width={width} height={height} />
      ))}
    </Canvas>
  );
}

const FLOAT = Array.from({ length: 18 }, (_, i) => ({ x: rnd(i, 21), y: rnd(i, 22), size: 0.8 + rnd(i, 23) * 1.8, rise: 0.06 + rnd(i, 24) * 0.12, sway: 6 + rnd(i, 25) * 14, phase: rnd(i, 26) }));

function Floater({ i, t, width, height, color }: { i: number; t: SharedValue<number>; width: number; height: number; color: string }) {
  const f = FLOAT[i]!;
  const pos = useDerivedValue(() => {
    const u = (t.value + f.phase) % 1;
    return [{ translateX: f.x * width + Math.sin(u * Math.PI * 2) * f.sway }, { translateY: f.y * height - u * height * f.rise }];
  });
  const fade = useDerivedValue(() => Math.sin(((t.value + f.phase) % 1) * Math.PI) * 0.5);
  return (
    <Group transform={pos} opacity={fade}>
      <Circle cx={0} cy={0} r={f.size} color={color} />
    </Group>
  );
}

/**
 * The locked door at rest: a halo behind the mark that breathes, and motes of brass dust hanging in the light.
 * Stops while the door opens.
 */
export function DoorAura({ width, height, cx, cy, r, ink, idle }: { width: number; height: number; cx: number; cy: number; r: number; ink: string; idle: boolean }) {
  const breath = useSharedValue(0);
  const drift = useSharedValue(0);
  useEffect(() => {
    if (!idle) {
      cancelAnimation(breath);
      cancelAnimation(drift);
      return;
    }
    breath.value = 0;
    breath.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin), reduceMotion: RM }), -1, true);
    drift.value = 0;
    drift.value = withRepeat(withTiming(1, { duration: 16000, easing: Easing.linear, reduceMotion: RM }), -1);
    return () => {
      cancelAnimation(breath);
      cancelAnimation(drift);
    };
  }, [idle, breath, drift]);
  const haloR = useDerivedValue(() => r * (1.5 + 0.28 * breath.value));
  const haloFade = useDerivedValue(() => 0.5 + 0.5 * breath.value);
  if (width <= 0 || height <= 0) return null;
  const i = hex(ink, '#F3EBDD');
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group opacity={haloFade}>
        <Circle cx={cx} cy={cy} r={haloR}>
          <RadialGradient c={vec(cx, cy)} r={r * 1.8} colors={['rgba(255,220,140,0.34)', 'rgba(255,220,140,0.1)', 'rgba(255,220,140,0)']} positions={[0, 0.5, 1]} />
        </Circle>
      </Group>
      {idle ? FLOAT.map((_, k) => <Floater key={k} i={k} t={drift} width={width} height={height} color={rgba(i, 0.8)} />) : null}
    </Canvas>
  );
}
