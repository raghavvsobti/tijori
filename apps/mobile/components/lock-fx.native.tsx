import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { BlurMask, Canvas, Circle, FractalNoise, Group, LinearGradient, Path, RadialGradient, Rect, Skia, vec } from '@shopify/react-native-skia';
import { frostFern, icicles, snowflake } from '../lib/weather';
import type { LockLook } from '../lib/lock-look';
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
export function SeamLight({ width, height, color = '#FFE9A8' }: { width: number; height: number; color?: string }) {
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Rect x={width - 70} y={0} width={70} height={height}>
        <LinearGradient start={vec(width - 70, 0)} end={vec(width, 0)} colors={['rgba(255,214,120,0)', 'rgba(255,214,120,0.34)']} />
      </Rect>
      <Rect x={width - 5} y={10} width={5} height={height - 20} color={color}>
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

function Mote({ i, t, cx, cy, reach, look }: { i: number; t: SharedValue<number>; cx: number; cy: number; reach: number; look: LockLook }) {
  const m = MOTES[i]!;
  // Christmas: the light carries snow crystals out, not dust
  const flake = useMemo(() => (look.air === 'snow' ? Skia.Path.MakeFromSVGString(snowflake(0, 0, m.size * 2.4, m.angle, 1)) : null), [look.air, m.size, m.angle]);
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
      <Circle cx={0} cy={0} r={m.size * 2.6} color={look.moteGlow}>
        <BlurMask blur={m.size * 2} style="normal" />
      </Circle>
      {flake ? <Path path={flake} style="stroke" strokeWidth={1} strokeCap="round" color={look.mote} /> : <Circle cx={0} cy={0} r={m.size} color={look.mote} />}
    </Group>
  );
}

/**
 * What pours out of the safe as the door swings: a bloom of warm light, soft rays that turn slowly, one ring of light
 * racing outwards, and gold dust drifting up. Runs once on its own clock for `ms`, starting `delay` ms after it mounts.
 */
export function VaultBurst({ width, height, ms, delay, look }: { width: number; height: number; ms: number; delay: number; look: LockLook }) {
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
          <RadialGradient c={vec(cx, cy)} r={reach} colors={look.flood} positions={[0, 0.3, 0.7, 1]} />
        </Rect>
      </Group>
      <Group opacity={rayFade} blendMode="plus">
        <Group transform={rayTurn}>
          <Path path={rays} color={look.ray}>
            <BlurMask blur={14} style="normal" />
          </Path>
        </Group>
      </Group>
      <Group opacity={flood} blendMode="plus">
        <Circle cx={cx} cy={cy} r={bloomR}>
          <RadialGradient c={vec(cx, cy)} r={reach} colors={['rgba(255,255,255,0.95)', `rgba(${look.halo},0.4)`, `rgba(${look.halo},0)`]} positions={[0, 0.22, 0.6]} />
        </Circle>
      </Group>
      <Circle cx={cx} cy={cy} r={ringR} style="stroke" strokeWidth={ringW} color={look.seam} opacity={ringFade}>
        <BlurMask blur={10} style="normal" />
      </Circle>
      {MOTES.map((_, i) => (
        <Mote key={i} i={i} t={t} cx={cx} cy={cy} reach={Math.min(width, height)} look={look} />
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
export function LeverImpact({ width, height, cx, cy, r, ms, delay, color = '#FFE9A8' }: { width: number; height: number; cx: number; cy: number; r: number; ms: number; delay: number; color?: string }) {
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
      <Circle cx={cx} cy={cy} r={ringR} style="stroke" strokeWidth={ringW} color={color} opacity={ringFade}>
        <BlurMask blur={5} style="normal" />
      </Circle>
      {DUST.map((_, i) => (
        <Dust key={i} i={i} t={t} width={width} height={height} />
      ))}
    </Canvas>
  );
}

const FLOAT = Array.from({ length: 22 }, (_, i) => ({
  x: rnd(i, 21),
  y: rnd(i, 22),
  size: 0.8 + rnd(i, 23) * 1.8,
  rise: 0.06 + rnd(i, 24) * 0.12,
  sway: 6 + rnd(i, 25) * 14,
  phase: rnd(i, 26),
  turns: (i % 2 ? -1 : 1) * (1 + Math.round(rnd(i, 27) * 2)),
  falls: 1 + Math.round(rnd(i, 28) * 2),
  blinks: 3 + Math.round(rnd(i, 29) * 5),
}));
const TAU = Math.PI * 2;
const star4 = (r: number): string => `M0 ${-r}Q${r * 0.14} ${-r * 0.14} ${r} 0Q${r * 0.14} ${r * 0.14} 0 ${r}Q${-r * 0.14} ${r * 0.14} ${-r} 0Q${-r * 0.14} ${-r * 0.14} 0 ${-r}Z`;

/** One thing hanging in the air over the locked door. What it is depends on the theme. */
function Floater({ i, t, width, height, color, look }: { i: number; t: SharedValue<number>; width: number; height: number; color: string; look: LockLook }) {
  const f = FLOAT[i]!;
  const air = look.air;
  const shape = useMemo(() => {
    if (air === 'snow') return Skia.Path.MakeFromSVGString(snowflake(0, 0, 3 + f.size * 3.4, 0, f.size > 1.7 ? 2 : 1));
    if (air === 'sparkle' || air === 'stars') return Skia.Path.MakeFromSVGString(star4(2 + f.size * (air === 'sparkle' ? 3.2 : 1.8)));
    return null;
  }, [air, f.size]);
  const pos = useDerivedValue(() => {
    if (air === 'snow') {
      // falls the whole door, swaying and turning
      const u = (t.value * f.falls + f.phase) % 1;
      return [{ translateX: f.x * width + Math.sin(t.value * TAU * (f.blinks - 1)) * f.sway }, { translateY: u * (height + 40) - 20 }, { rotate: t.value * TAU * f.turns }];
    }
    if (air === 'embers') {
      // rises from the foot of the door like sparks off a lamp
      const u = (t.value * (f.falls + 1) + f.phase) % 1;
      return [{ translateX: f.x * width + Math.sin(u * TAU * 1.5 + f.phase * 6) * f.sway }, { translateY: height - u * height * (0.5 + f.rise * 3) }, { rotate: 0 }];
    }
    if (air === 'sparkle' || air === 'stars') return [{ translateX: f.x * width }, { translateY: f.y * height * (air === 'stars' ? 0.55 : 1) }, { rotate: 0 }];
    const u = (t.value + f.phase) % 1;
    return [{ translateX: f.x * width + Math.sin(u * TAU) * f.sway }, { translateY: f.y * height - u * height * f.rise }, { rotate: 0 }];
  });
  const fade = useDerivedValue(() => {
    if (air === 'snow') return 0.55 + 0.35 * f.phase;
    if (air === 'embers') {
      const u = (t.value * (f.falls + 1) + f.phase) % 1;
      return Math.sin(u * Math.PI) * (0.6 + 0.4 * Math.sin(u * 40 + i));
    }
    if (air === 'sparkle' || air === 'stars') return Math.max(0, Math.sin(t.value * TAU * f.blinks + f.phase * TAU)) * (air === 'stars' ? 0.85 : 0.75);
    return Math.sin(((t.value + f.phase) % 1) * Math.PI) * 0.5;
  });
  return (
    <Group transform={pos} opacity={fade}>
      {air === 'embers' ? (
        <>
          <Circle cx={0} cy={0} r={f.size * 3} color={look.moteGlow}>
            <BlurMask blur={f.size * 2} style="normal" />
          </Circle>
          <Circle cx={0} cy={0} r={f.size} color={look.mote} />
        </>
      ) : shape ? (
        air === 'snow' ? (
          <Path path={shape} style="stroke" strokeWidth={1} strokeCap="round" color="rgba(255,255,255,0.9)" />
        ) : (
          <Path path={shape} color={look.mote} />
        )
      ) : (
        <Circle cx={0} cy={0} r={f.size} color={color} />
      )}
    </Group>
  );
}

/**
 * The locked door at rest, dressed for the theme. Always: a halo behind the mark that breathes. Then the air:
 * brass dust (the plain themes), falling snow crystals with frost in the corners and icicles along the top (Christmas),
 * sparks rising off the lamps (Diwali), gold glitter (New Year), or a crescent among blinking stars (Eid).
 */
export function DoorAura({ width, height, cx, cy, r, ink, idle, look }: { width: number; height: number; cx: number; cy: number; r: number; ink: string; idle: boolean; look: LockLook }) {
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
    drift.value = withRepeat(withTiming(1, { duration: look.air === 'dust' ? 16000 : 24000, easing: Easing.linear, reduceMotion: RM }), -1);
    return () => {
      cancelAnimation(breath);
      cancelAnimation(drift);
    };
  }, [idle, breath, drift, look.air]);
  const haloR = useDerivedValue(() => r * (1.5 + 0.28 * breath.value));
  const haloFade = useDerivedValue(() => 0.5 + 0.5 * breath.value);
  const ice = useMemo(() => {
    if (look.air !== 'snow' || width <= 0) return null;
    const reach = Math.min(190, width * 0.5);
    return {
      top: Skia.Path.MakeFromSVGString(icicles(width, 3.7, 46, 20)),
      tl: Skia.Path.MakeFromSVGString(frostFern(reach, 0.06, Math.PI / 2 - 0.06, 4.3, 6)),
      tr: Skia.Path.MakeFromSVGString(frostFern(reach * 0.8, Math.PI / 2 + 0.06, Math.PI - 0.06, 7.9, 5)),
      bl: Skia.Path.MakeFromSVGString(frostFern(reach * 0.9, -Math.PI / 2 + 0.06, -0.06, 2.1, 5)),
      br: Skia.Path.MakeFromSVGString(frostFern(reach, Math.PI + 0.06, Math.PI * 1.5 - 0.06, 9.4, 6)),
    };
  }, [look.air, width]);
  const moon = useMemo(() => (look.air === 'stars' ? Skia.Path.MakeFromSVGString('M30 4a18 18 0 1 0 10 26A15 15 0 0 1 30 4z') : null), [look.air]);
  if (width <= 0 || height <= 0) return null;
  const i = hex(ink, '#F3EBDD');
  const fern = (path: ReturnType<typeof Skia.Path.MakeFromSVGString>, x: number, y: number) =>
    path ? (
      <Group transform={[{ translateX: x }, { translateY: y }]}>
        <Path path={path} style="stroke" strokeWidth={2.6} strokeCap="round" color="rgba(170,222,250,0.28)">
          <BlurMask blur={2.4} style="normal" />
        </Path>
        <Path path={path} style="stroke" strokeWidth={1} strokeCap="round" color="rgba(244,252,255,0.85)" />
      </Group>
    ) : null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      {look.air === 'snow' ? (
        <>
          {/* a cold wash over the steel, frost in from all four corners, ice hanging off the top of the frame */}
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={['rgba(190,232,255,0.2)', 'rgba(190,232,255,0.03)', 'rgba(190,232,255,0.14)']} positions={[0, 0.5, 1]} />
          </Rect>
          <Group opacity={haloFade}>
            {fern(ice?.tl ?? null, 0, 0)}
            {fern(ice?.tr ?? null, width, 0)}
            {fern(ice?.bl ?? null, 0, height)}
            {fern(ice?.br ?? null, width, height)}
          </Group>
          {ice?.top ? (
            <>
              <Path path={ice.top}>
                <LinearGradient start={vec(0, 0)} end={vec(0, 46)} colors={['rgba(244,252,255,0.95)', 'rgba(176,226,250,0.7)', 'rgba(140,206,240,0.3)']} positions={[0, 0.5, 1]} />
              </Path>
              <Path path={ice.top} style="stroke" strokeWidth={0.8} color="rgba(255,255,255,0.7)" />
            </>
          ) : null}
        </>
      ) : null}
      {look.air === 'embers' ? (
        <Rect x={0} y={height * 0.55} width={width} height={height * 0.45}>
          <LinearGradient start={vec(0, height * 0.55)} end={vec(0, height)} colors={[`rgba(${look.halo},0)`, `rgba(${look.halo},0.22)`]} />
        </Rect>
      ) : null}
      {moon ? (
        <Group transform={[{ translateX: width - 96 }, { translateY: 70 }, { scale: 1.3 }]}>
          <Path path={moon} color={look.moteGlow}>
            <BlurMask blur={9} style="normal" />
          </Path>
          <Path path={moon} color={look.mote} />
        </Group>
      ) : null}
      <Group opacity={haloFade}>
        <Circle cx={cx} cy={cy} r={haloR}>
          <RadialGradient c={vec(cx, cy)} r={r * 1.8} colors={[`rgba(${look.halo},0.34)`, `rgba(${look.halo},0.1)`, `rgba(${look.halo},0)`]} positions={[0, 0.5, 1]} />
        </Circle>
      </Group>
      {idle ? FLOAT.map((_, k) => <Floater key={k} i={k} t={drift} width={width} height={height} color={rgba(i, 0.8)} look={look} />) : null}
    </Canvas>
  );
}

function Ripple({ t, x, y, color }: { t: SharedValue<number>; x: SharedValue<number>; y: SharedValue<number>; color: string }) {
  const at = useDerivedValue(() => [{ translateX: x.value }, { translateY: y.value }]);
  const r1 = useDerivedValue(() => 18 + t.value * 170);
  const r2 = useDerivedValue(() => 8 + Math.max(0, t.value - 0.18) * 150);
  const w1 = useDerivedValue(() => 1.5 + 7 * (1 - t.value));
  const fade = useDerivedValue(() => (t.value <= 0 || t.value >= 1 ? 0 : (1 - t.value) * 0.55));
  const glow = useDerivedValue(() => (t.value <= 0 || t.value >= 1 ? 0 : Math.max(0, 1 - t.value * 2.2) * 0.3));
  return (
    <Group transform={at}>
      <Circle cx={0} cy={0} r={70} color={color} opacity={glow}>
        <BlurMask blur={26} style="normal" />
      </Circle>
      <Circle cx={0} cy={0} r={r1} style="stroke" strokeWidth={w1} color={color} opacity={fade}>
        <BlurMask blur={3} style="normal" />
      </Circle>
      <Circle cx={0} cy={0} r={r2} style="stroke" strokeWidth={1.5} color={color} opacity={fade} />
    </Group>
  );
}

/**
 * The door answers a finger: wherever it is touched, a ring of light spreads over the steel, like a stone in still water.
 * Three touches can ring at once. `tap.n` counts up so the same spot can be touched twice.
 */
export function DoorRipples({ width, height, tap, color }: { width: number; height: number; tap: { x: number; y: number; n: number } | null; color: string }) {
  const t0 = useSharedValue(0);
  const t1 = useSharedValue(0);
  const t2 = useSharedValue(0);
  const x0 = useSharedValue(0);
  const x1 = useSharedValue(0);
  const x2 = useSharedValue(0);
  const y0 = useSharedValue(0);
  const y1 = useSharedValue(0);
  const y2 = useSharedValue(0);
  useEffect(() => {
    if (!tap) return;
    const slot = tap.n % 3;
    const t = slot === 0 ? t0 : slot === 1 ? t1 : t2;
    const x = slot === 0 ? x0 : slot === 1 ? x1 : x2;
    const y = slot === 0 ? y0 : slot === 1 ? y1 : y2;
    x.value = tap.x;
    y.value = tap.y;
    t.value = 0;
    t.value = withTiming(1, { duration: 950, easing: Easing.out(Easing.cubic), reduceMotion: RM });
  }, [tap, t0, t1, t2, x0, x1, x2, y0, y1, y2]);
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group blendMode="plus">
        <Ripple t={t0} x={x0} y={y0} color={color} />
        <Ripple t={t1} x={x1} y={y1} color={color} />
        <Ripple t={t2} x={x2} y={y2} color={color} />
      </Group>
    </Canvas>
  );
}

/**
 * The print is accepted: the mark flares, and two waves of light run out from it across the whole door before the dial
 * starts to turn. Runs once for `ms` from the moment it mounts.
 */
export function AcceptWave({ width, height, cx, cy, ms, look }: { width: number; height: number; cx: number; cy: number; ms: number; look: LockLook }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withTiming(1, { duration: ms, easing: Easing.out(Easing.quad), reduceMotion: RM });
    return () => cancelAnimation(t);
  }, [t, ms]);
  const reach = Math.hypot(width, height);
  const r1 = useDerivedValue(() => 60 + t.value * reach);
  const r2 = useDerivedValue(() => 40 + Math.max(0, t.value - 0.22) * reach * 0.9);
  const w1 = useDerivedValue(() => 4 + 26 * t.value);
  const fade = useDerivedValue(() => (t.value >= 1 ? 0 : (1 - t.value) * 0.8));
  const flare = useDerivedValue(() => (t.value >= 1 ? 0 : Math.max(0, 1 - t.value * 2.4)));
  const flareR = useDerivedValue(() => 90 + t.value * 220);
  if (width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group blendMode="plus">
        <Circle cx={cx} cy={cy} r={flareR} opacity={flare}>
          <RadialGradient c={vec(cx, cy)} r={310} colors={[`rgba(${look.halo},0.75)`, `rgba(${look.halo},0.22)`, `rgba(${look.halo},0)`]} positions={[0, 0.45, 1]} />
        </Circle>
        <Circle cx={cx} cy={cy} r={r1} style="stroke" strokeWidth={w1} color={look.seam} opacity={fade}>
          <BlurMask blur={12} style="normal" />
        </Circle>
        <Circle cx={cx} cy={cy} r={r2} style="stroke" strokeWidth={2} color={look.seam} opacity={fade} />
      </Group>
    </Canvas>
  );
}
