import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useIsFocused } from 'expo-router';
import { BlurMask, Canvas, Circle, Group, LinearGradient, Path, RadialGradient, Rect, Skia, rect, rrect, vec, type SkPath } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { circle, star } from '../lib/festive-art';
import { LEGS, PINE, SLEIGH, SLEIGH_FOOT, TREE, TREE_LIGHTS, TREE_TOP, frostFern, icicles, lightString, ridgeY, rnd, snowflake, type Bulb, type Part, type Weather } from '../lib/weather';

/** The Christmas theme's weather, drawn with Skia on the phone. The web build and tests use weather.tsx, which draws nothing. */
export const HAS_WEATHER = true;

const TAU = Math.PI * 2;
const svg = (d: string): SkPath | null => Skia.Path.MakeFromSVGString(d);

/** One turn every minute. Everything in the scene is a whole number of beats of it, so nothing jumps when it wraps. */
function useClock(active: boolean): SharedValue<number> {
  const clock = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(clock);
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: 60000, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1);
    return () => cancelAnimation(clock);
  }, [active, clock]);
  return clock;
}

function Parts({ parts }: { parts: Part[] }) {
  const made = useMemo(() => parts.map((p) => ({ p, path: svg(p.d) })), [parts]);
  return (
    <>
      {made.map(({ p, path }, i) =>
        !path ? null : p.stroke ? (
          <Path key={i} path={path} style="stroke" strokeWidth={p.width ?? 1} strokeCap="round" strokeJoin="round" color={p.stroke} opacity={p.opacity ?? 1} />
        ) : (
          <Path key={i} path={path} color={p.fill ?? '#000000'} opacity={p.opacity ?? 1} />
        ),
      )}
    </>
  );
}

function Pine({ x, y, scale, opacity = 1 }: { x: number; y: number; scale: number; opacity?: number }) {
  return (
    <Group transform={[{ translateX: x }, { translateY: y }, { scale }]} opacity={opacity}>
      <Parts parts={PINE} />
    </Group>
  );
}

/** Snow crystals scattered over one page, as a single stroked path. Drawn twice, one page apart, so the fall never shows a seam. */
function flakes(seed: number, count: number, w: number, h: number, min: number, max: number, detail: 0 | 1 | 2): SkPath | null {
  let d = '';
  for (let i = 0; i < count; i++) d += snowflake(rnd(i, seed) * w, rnd(i, seed + 0.37) * h, min + rnd(i, seed + 0.71) * (max - min), rnd(i, seed + 1.13) * Math.PI, detail);
  return svg(d);
}

function SnowLayer({
  clock,
  path,
  height,
  beats,
  sway,
  drift,
  color,
  stroke,
}: {
  clock: SharedValue<number>;
  path: SkPath | null;
  height: number;
  /** Falls of one page per minute. */ beats: number;
  sway: number;
  drift: number;
  color: string;
  stroke: number;
}) {
  const a = useDerivedValue(() => [{ translateX: Math.sin(clock.value * TAU * drift) * sway }, { translateY: ((clock.value * beats) % 1) * height }]);
  const b = useDerivedValue(() => [{ translateX: Math.sin(clock.value * TAU * drift) * sway }, { translateY: ((clock.value * beats) % 1) * height - height }]);
  if (!path) return null;
  return (
    <>
      <Group transform={a}>
        <Path path={path} style="stroke" strokeWidth={stroke} strokeCap="round" color={color} />
      </Group>
      <Group transform={b}>
        <Path path={path} style="stroke" strokeWidth={stroke} strokeCap="round" color={color} />
      </Group>
    </>
  );
}

const NEAR = Array.from({ length: 9 }, (_, i) => ({
  x: rnd(i, 4.7),
  start: rnd(i, 5.3),
  r: 6.5 + rnd(i, 6.1) * 5.5,
  falls: 6 + Math.round(rnd(i, 7.9) * 4),
  turns: (i % 2 ? -1 : 1) * (2 + Math.round(rnd(i, 8.3) * 3)),
  sway: 10 + rnd(i, 9.7) * 16,
  swings: 5 + Math.round(rnd(i, 3.9) * 5),
}));

/** One big crystal close to the eye: it falls, sways and slowly turns on its own. */
function BigFlake({ clock, i, width, height }: { clock: SharedValue<number>; i: number; width: number; height: number }) {
  const f = NEAR[i]!;
  const path = useMemo(() => svg(snowflake(0, 0, f.r, 0, 2)), [f.r]);
  const move = useDerivedValue(() => {
    const u = (clock.value * f.falls + f.start) % 1;
    return [{ translateX: f.x * width + Math.sin(clock.value * TAU * f.swings) * f.sway }, { translateY: u * (height + 60) - 30 }, { rotate: clock.value * TAU * f.turns }];
  });
  if (!path) return null;
  return (
    <Group transform={move}>
      <Path path={path} style="stroke" strokeWidth={2.6} strokeCap="round" color="rgba(190,230,255,0.22)">
        <BlurMask blur={2.2} style="normal" />
      </Path>
      <Path path={path} style="stroke" strokeWidth={1.15} strokeCap="round" color="rgba(255,255,255,0.82)" />
    </Group>
  );
}

/** Frost that has crept in from a corner: a wide soft bloom of ice with sharp white ferns over it. */
function FrostCorner({ x, y, from, to, reach, seed, strength }: { x: number; y: number; from: number; to: number; reach: number; seed: number; strength: number }) {
  const fern = useMemo(() => svg(frostFern(reach, from, to, seed)), [reach, from, to, seed]);
  if (!fern) return null;
  return (
    <Group transform={[{ translateX: x }, { translateY: y }]} opacity={strength}>
      <Circle cx={0} cy={0} r={reach * 0.9}>
        <RadialGradient c={vec(0, 0)} r={reach * 0.9} colors={['rgba(206,238,255,0.5)', 'rgba(206,238,255,0.12)', 'rgba(206,238,255,0)']} positions={[0, 0.55, 1]} />
      </Circle>
      <Path path={fern} style="stroke" strokeWidth={2.4} strokeCap="round" color="rgba(170,222,250,0.3)">
        <BlurMask blur={2} style="normal" />
      </Path>
      <Path path={fern} style="stroke" strokeWidth={0.9} strokeCap="round" color="rgba(244,252,255,0.9)" />
    </Group>
  );
}

function Leg({ clock, leg }: { clock: SharedValue<number>; leg: (typeof LEGS)[number] }) {
  const path = useMemo(() => svg(`M${leg.x} ${leg.y}l0 ${leg.len}`), [leg]);
  const swing = useDerivedValue(() => [{ rotate: Math.sin(clock.value * TAU * 140) * (leg.lead ? 0.5 : -0.5) }]);
  if (!path) return null;
  return (
    <Group origin={vec(leg.x, leg.y)} transform={swing}>
      <Path path={path} style="stroke" strokeWidth={leg.width} strokeCap="round" color={leg.color} />
    </Group>
  );
}

/** One set of lights: each a soft halo with a bright bulb in it. The two sets take turns, twice a second, fading into each other. */
function Bulbs({ clock, set, lead, bright }: { clock: SharedValue<number>; set: Bulb[]; lead?: boolean; /** Night: the halos show. By day only the bulbs do. */ bright: boolean }) {
  const made = useMemo(() => {
    const colors = [...new Set(set.map((b) => b.color))];
    return colors.map((color) => ({
      color,
      bulb: svg(
        set
          .filter((b) => b.color === color)
          .map((b) => circle(b.x, b.y, b.r))
          .join(''),
      ),
      halo: svg(
        set
          .filter((b) => b.color === color)
          .map((b) => circle(b.x, b.y, b.r * 2.6))
          .join(''),
      ),
    }));
  }, [set]);
  const glow = useDerivedValue(() => {
    const wave = Math.sin(clock.value * TAU * 45) * (lead ? 1 : -1);
    return 0.3 + 0.7 * Math.min(1, Math.max(0, wave * 1.6 + 0.5));
  });
  return (
    <Group opacity={glow}>
      {made.map((m) => (
        <Group key={m.color}>
          {bright && m.halo ? (
            <Path path={m.halo} color={m.color} opacity={0.4}>
              <BlurMask blur={4} style="normal" />
            </Path>
          ) : null}
          {m.bulb ? <Path path={m.bulb} color={m.color} /> : null}
        </Group>
      ))}
    </Group>
  );
}

/** The decorated tree: lights blinking in turn, a star on top that breathes, a warm pool of light round it at night. */
function Tree({ clock, x, y, scale, bright }: { clock: SharedValue<number>; x: number; y: number; scale: number; bright: boolean }) {
  const top = useMemo(() => svg(star(TREE_TOP.x, TREE_TOP.y, 8, 0.45)), []);
  const pulse = useDerivedValue(() => 0.55 + 0.45 * Math.sin(clock.value * TAU * 30));
  return (
    <Group transform={[{ translateX: x }, { translateY: y }, { scale }]}>
      {bright ? (
        <Circle cx={0} cy={-36} r={62}>
          <RadialGradient c={vec(0, -36)} r={62} colors={['rgba(255,214,120,0.28)', 'rgba(255,214,120,0)']} />
        </Circle>
      ) : null}
      <Parts parts={TREE} />
      <Bulbs clock={clock} set={TREE_LIGHTS[0]} lead bright={bright} />
      <Bulbs clock={clock} set={TREE_LIGHTS[1]} bright={bright} />
      <Group opacity={pulse}>
        <Circle cx={TREE_TOP.x} cy={TREE_TOP.y} r={15} color="rgba(255,226,140,0.55)">
          <BlurMask blur={7} style="normal" />
        </Circle>
      </Group>
      {top ? <Path path={top} color="#FFD45C" /> : null}
      {top ? <Path path={top} style="stroke" strokeWidth={0.8} color="#B8862B" /> : null}
    </Group>
  );
}

const RIDE_SECONDS = 15;
const SLEIGH_SCALE = 0.62;

/** The sleigh: crosses the ridge every quarter minute, tilting with the slope, legs galloping, snow kicked up behind. */
function Sleigh({ clock, width, base }: { clock: SharedValue<number>; width: number; base: number }) {
  const move = useDerivedValue(() => {
    const phase = ((clock.value * 60) % RIDE_SECONDS) / RIDE_SECONDS;
    const p = Math.min(1, phase / 0.8);
    const x = -90 + p * (width + 180);
    const y = base + ridgeY(x, width);
    const tilt = Math.atan((ridgeY(x + 8, width) - ridgeY(x - 8, width)) / 16);
    const bob = Math.sin(clock.value * TAU * 140) * 1.2;
    return [{ translateX: x }, { translateY: y + bob }, { rotate: tilt }, { scale: SLEIGH_SCALE }, { translateX: -SLEIGH_FOOT.x }, { translateY: -SLEIGH_FOOT.y }];
  });
  const spray = useDerivedValue(() => [{ translateX: -((clock.value * 120) % 1) * 22 }, { translateY: -((clock.value * 120) % 1) * 8 }]);
  const sprayFade = useDerivedValue(() => 1 - ((clock.value * 120) % 1));
  return (
    <Group transform={move}>
      <Group transform={spray} opacity={sprayFade}>
        <Circle cx={6} cy={60} r={3} color="rgba(255,255,255,0.85)" />
        <Circle cx={-6} cy={56} r={2.2} color="rgba(255,255,255,0.6)" />
        <Circle cx={-18} cy={60} r={1.8} color="rgba(255,255,255,0.45)" />
        <Circle cx={-2} cy={50} r={1.5} color="#FFE9A8" />
        <Circle cx={-26} cy={52} r={1.3} color="rgba(255,233,168,0.7)" />
      </Group>
      {LEGS.slice(0, 2).map((l, i) => (
        <Leg key={i} clock={clock} leg={l} />
      ))}
      <Parts parts={SLEIGH} />
      {LEGS.slice(2).map((l, i) => (
        <Leg key={i} clock={clock} leg={l} />
      ))}
    </Group>
  );
}

function hill(width: number, base: number, depth: number, f: (x: number) => number): SkPath | null {
  let d = `M0 ${base + depth}L0 ${(base + f(0)).toFixed(1)}`;
  for (let x = 12; x <= width + 12; x += 12) d += `L${x} ${(base + f(x)).toFixed(1)}`;
  return svg(`${d}L${width + 12} ${base + depth}Z`);
}
function crest(width: number, base: number, f: (x: number) => number): SkPath | null {
  let d = `M0 ${(base + f(0)).toFixed(1)}`;
  for (let x = 12; x <= width + 12; x += 12) d += `L${x} ${(base + f(x)).toFixed(1)}`;
  return svg(d);
}

/**
 * The scene behind a page: sky, ridge with pines and the sleigh in the band under the header, and the weather.
 * Snow: stars, a moon and two depths of falling snow down the whole page. Sun: a turning sun, frost in the corner
 * and glints along the ridge. `top` is where the header ends; the ridge sits in the 64 px band below it.
 */
export function WeatherBackdrop({ width, height, top, mode, band = true }: { width: number; height: number; top: number; mode: Weather; /** False on sheets: sky and weather only, no ridge or sleigh. */ band?: boolean }) {
  const focused = useIsFocused();
  const clock = useClock(focused);
  const base = top + 50;
  const string = useMemo(() => lightString(width, top + 1), [width, top]);
  const treeX = width - 62;
  const snowing = mode === 'snow';
  const ink = snowing ? '#E4EEF0' : '#F4FBFF';
  const art = useMemo(() => {
    const front = (x: number) => ridgeY(x, width);
    const back = (x: number) => ridgeY(x * 0.8 + 90, width) * 0.8;
    return {
      back: hill(width, base - 14, 70, back),
      front: hill(width, base, 90, front),
      crest: crest(width, base, front),
      far: flakes(1.3, 30, width, height, 1.5, 2.6, 0),
      mid: flakes(2.9, 18, width, height, 3.2, 5.4, 1),
      stars: svg(Array.from({ length: 16 }, (_, i) => circle(rnd(i, 5.1) * width, rnd(i, 6.3) * (top + 30), 0.5 + rnd(i, 7.7) * 0.8)).join('')),
      moon: svg('M30 4a18 18 0 1 0 10 26A15 15 0 0 1 30 4z'),
      rays: svg(
        Array.from(
          { length: 12 },
          (_, i) =>
            `M${(Math.cos((i * TAU) / 12 - 0.06) * 24).toFixed(1)} ${(Math.sin((i * TAU) / 12 - 0.06) * 24).toFixed(1)}L${(Math.cos((i * TAU) / 12) * (i % 2 ? 36 : 42)).toFixed(1)} ${(Math.sin((i * TAU) / 12) * (i % 2 ? 36 : 42)).toFixed(1)}L${(Math.cos((i * TAU) / 12 + 0.06) * 24).toFixed(1)} ${(Math.sin((i * TAU) / 12 + 0.06) * 24).toFixed(1)}Z`,
        ).join(''),
      ),
      glints: svg([0.1, 0.27, 0.46, 0.63, 0.8, 0.93].map((u, i) => star(u * width, base + front(u * width) + 6 + (i % 2) * 8, 4 + (i % 3) * 1.5, 0.22)).join('')),
    };
  }, [width, height, top, base]);
  const twinkle = useDerivedValue(() => 0.5 + 0.5 * Math.sin(clock.value * TAU * 24));
  const twinkle2 = useDerivedValue(() => 0.5 + 0.5 * Math.sin(clock.value * TAU * 24 + 2));
  const turn = useDerivedValue(() => [{ rotate: clock.value * TAU }]);
  if (width <= 0 || height <= 0) return null;
  const sun = vec(width * 0.54, top + 22);
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      {snowing ? (
        <>
          <Rect x={0} y={0} width={width} height={top + 160}>
            <RadialGradient c={vec(width * 0.2, 0)} r={width * 0.8} colors={['rgba(84,180,150,0.26)', 'rgba(84,180,150,0)']} />
          </Rect>
          <Rect x={0} y={0} width={width} height={top + 160}>
            <RadialGradient c={vec(width * 0.92, 20)} r={width * 0.7} colors={['rgba(120,150,230,0.22)', 'rgba(120,150,230,0)']} />
          </Rect>
          {art.stars ? <Path path={art.stars} color="#FFFFFF" opacity={twinkle} /> : null}
          {band && art.moon ? (
            <Group transform={[{ translateX: width * 0.5 }, { translateY: top + 2 }, { scale: 0.7 }]}>
              <Path path={art.moon} color="rgba(255,244,214,0.5)">
                <BlurMask blur={8} style="normal" />
              </Path>
              <Path path={art.moon} color="#FFF4D6" />
            </Group>
          ) : null}
        </>
      ) : (
        <>
          <Rect x={0} y={0} width={width} height={top + 220}>
            <LinearGradient start={vec(0, 0)} end={vec(0, top + 220)} colors={['rgba(64,150,160,0.42)', 'rgba(40,110,100,0.18)', 'rgba(40,110,100,0)']} positions={[0, 0.5, 1]} />
          </Rect>
          <Rect x={0} y={0} width={width} height={top + 220}>
            <RadialGradient c={sun} r={width * 0.75} colors={['rgba(255,214,130,0.5)', 'rgba(255,200,120,0.14)', 'rgba(255,200,120,0)']} positions={[0, 0.45, 1]} />
          </Rect>
          {band ? (
            <>
              <Group origin={sun} transform={turn}>
                <Group transform={[{ translateX: sun.x }, { translateY: sun.y }]}>{art.rays ? <Path path={art.rays} color="rgba(255,231,166,0.85)" /> : null}</Group>
              </Group>
              <Circle cx={sun.x} cy={sun.y} r={26} color="rgba(255,233,176,0.5)">
                <BlurMask blur={8} style="normal" />
              </Circle>
              <Circle cx={sun.x} cy={sun.y} r={17} color="#FFF6D8" />
            </>
          ) : null}
        </>
      )}

      {band ? (
        <>
          {art.back ? <Path path={art.back} color={snowing ? 'rgba(94,127,134,0.5)' : 'rgba(156,198,207,0.5)'} /> : null}
          <Pine x={width * 0.16} y={base - 16} scale={0.42} opacity={0.75} />
          <Pine x={width * 0.76} y={base - 20} scale={0.5} opacity={0.75} />
          <Pine x={width * 0.84} y={base - 22} scale={0.6} opacity={0.75} />
          {art.front ? (
            <Path path={art.front}>
              <LinearGradient start={vec(0, base - 20)} end={vec(0, base + 90)} colors={[ink, snowing ? 'rgba(228,238,240,0.3)' : 'rgba(244,251,255,0.4)', 'rgba(228,238,240,0)']} positions={[0, 0.45, 1]} />
            </Path>
          ) : null}
          {art.crest ? <Path path={art.crest} style="stroke" strokeWidth={2} color="rgba(255,255,255,0.9)" /> : null}
          <Pine x={22} y={base + ridgeY(22, width) + 2} scale={0.7} />
          <Pine x={width - 14} y={base + ridgeY(width - 14, width) + 2} scale={0.55} />
          <Tree clock={clock} x={treeX} y={base + ridgeY(treeX, width) + 3} scale={0.8} bright={snowing} />
          {!snowing && art.glints ? (
            <>
              <Path path={art.glints} color="#FFFFFF" opacity={twinkle} />
              <Group transform={[{ translateX: 24 }, { translateY: 5 }]}>
                <Path path={art.glints} color="#FFFFFF" opacity={twinkle2} />
              </Group>
            </>
          ) : null}
          <Sleigh clock={clock} width={width} base={base} />
          <Path path={svg(string.wire)!} style="stroke" strokeWidth={1} color={snowing ? 'rgba(20,30,26,0.9)' : 'rgba(30,50,44,0.7)'} />
          <Bulbs clock={clock} set={string.sets[0]} lead bright={snowing} />
          <Bulbs clock={clock} set={string.sets[1]} bright={snowing} />
        </>
      ) : null}

      {snowing ? (
        <>
          <SnowLayer clock={clock} path={art.far} height={height} beats={4} sway={8} drift={5} color="rgba(255,255,255,0.55)" stroke={0.8} />
          <SnowLayer clock={clock} path={art.mid} height={height} beats={6} sway={12} drift={8} color="rgba(255,255,255,0.85)" stroke={0.95} />
        </>
      ) : null}
      {/* ice on the glass: frost creeping in from the top corners, stronger in the sun where it catches the light */}
      <FrostCorner x={0} y={0} from={0.08} to={Math.PI / 2 - 0.08} reach={Math.min(150, width * 0.4)} seed={4.3} strength={snowing ? 0.5 : 0.8} />
      <FrostCorner x={width} y={0} from={Math.PI / 2 + 0.08} to={Math.PI - 0.08} reach={Math.min(120, width * 0.32)} seed={7.9} strength={snowing ? 0.4 : 0.7} />
    </Canvas>
  );
}

/** The few big crystals closest to the eye. They fall over the cards, turning as they go, so keep them sparse. */
export function WeatherFront({ width, height, mode }: { width: number; height: number; mode: Weather }) {
  const focused = useIsFocused();
  const clock = useClock(focused && mode === 'snow');
  if (mode !== 'snow' || width <= 0 || height <= 0) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      {NEAR.map((_, i) => (
        <BigFlake key={i} clock={clock} i={i} width={width} height={height} />
      ))}
    </Canvas>
  );
}

const DRIPS = [0.19, 0.47, 0.76];

/**
 * What the weather leaves on the big card: snow settled along its top edge, or icicles hanging from it that drip in the sun.
 * Drawn inside the card, clipped to its corners.
 */
export function WeatherCap({ width, height, radius, mode, active = true }: { width: number; height: number; radius: number; mode: Weather; active?: boolean }) {
  const clock = useClock(active);
  const snowing = mode === 'snow';
  const art = useMemo(() => {
    let snow = `M0 0H${width}V7`;
    for (let x = width; x > 0; x -= 26) snow += `q-6.5 ${5 + rnd(x, 3.3) * 6} -13 0t-13 0`;
    return {
      snow: svg(`${snow}L0 7Z`),
      // under the snow the ice is short, in the sun it hangs long
      ice: svg(icicles(width, 8.1, snowing ? 15 : 30, snowing ? 13 : 16)),
      fernA: svg(frostFern(Math.min(110, width * 0.3), Math.PI + 0.1, Math.PI * 1.5 - 0.1, 2.2, 4)),
      fernB: svg(frostFern(Math.min(70, width * 0.2), -Math.PI / 2 + 0.1, -0.1, 5.6, 3)),
    };
  }, [width, snowing]);
  const clip = useMemo(() => rrect(rect(0, 0, width, height), radius, radius), [width, height, radius]);
  const d0 = useDerivedValue(() => [{ translateY: Math.max(0, ((clock.value * 18) % 1) - 0.45) * 160 }]);
  const d1 = useDerivedValue(() => [{ translateY: Math.max(0, ((clock.value * 18 + 0.37) % 1) - 0.45) * 160 }]);
  const d2 = useDerivedValue(() => [{ translateY: Math.max(0, ((clock.value * 18 + 0.71) % 1) - 0.45) * 160 }]);
  const f0 = useDerivedValue(() => ((clock.value * 18) % 1 < 0.45 ? 0 : 1 - (((clock.value * 18) % 1) - 0.45) / 0.55));
  const f1 = useDerivedValue(() => ((clock.value * 18 + 0.37) % 1 < 0.45 ? 0 : 1 - (((clock.value * 18 + 0.37) % 1) - 0.45) / 0.55));
  const f2 = useDerivedValue(() => ((clock.value * 18 + 0.71) % 1 < 0.45 ? 0 : 1 - (((clock.value * 18 + 0.71) % 1) - 0.45) / 0.55));
  // a band of light slides over the ice every ten seconds, then rests
  const band = Math.max(60, width * 0.3);
  const sheen = useDerivedValue(() => [{ translateX: -band * 2 + Math.min(1, ((clock.value * 6) % 1) / 0.22) * (width + band * 4) }, { skewX: -0.4 }]);
  const glint = useDerivedValue(() => 0.35 + 0.65 * Math.abs(Math.sin(clock.value * TAU * 15)));
  if (width <= 0 || height <= 0) return null;
  const drips = [
    [d0, f0],
    [d1, f1],
    [d2, f2],
  ] as const;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group clip={clip}>
        {/* the card is glazed: frost in two corners, a cold rim, and light sliding across */}
        <Group transform={[{ translateX: width }, { translateY: height }]} opacity={snowing ? 0.4 : 0.6}>
          {art.fernA ? <Path path={art.fernA} style="stroke" strokeWidth={0.9} strokeCap="round" color="rgba(236,250,255,0.9)" /> : null}
        </Group>
        <Group transform={[{ translateX: 0 }, { translateY: height }]} opacity={snowing ? 0.3 : 0.45}>
          {art.fernB ? <Path path={art.fernB} style="stroke" strokeWidth={0.9} strokeCap="round" color="rgba(236,250,255,0.9)" /> : null}
        </Group>
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient start={vec(0, height * 0.5)} end={vec(0, height)} colors={['rgba(190,232,255,0)', 'rgba(190,232,255,0.1)']} />
        </Rect>
        <Group transform={sheen}>
          <Rect x={0} y={-20} width={band} height={height + 40}>
            <LinearGradient start={vec(0, 0)} end={vec(band, 0)} colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.13)', 'rgba(255,255,255,0.03)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0)']} positions={[0, 0.4, 0.55, 0.7, 1]} />
          </Rect>
        </Group>
        {art.ice ? (
          <Group transform={[{ translateY: snowing ? 6 : 0 }]}>
            <Path path={art.ice} color="rgba(0,20,30,0.2)" transform={[{ translateY: 2 }]}>
              <BlurMask blur={3} style="normal" />
            </Path>
            <Path path={art.ice}>
              <LinearGradient start={vec(0, 0)} end={vec(0, snowing ? 16 : 30)} colors={['rgba(244,252,255,0.96)', 'rgba(176,226,250,0.72)', 'rgba(140,206,240,0.34)']} positions={[0, 0.5, 1]} />
            </Path>
            <Path path={art.ice} style="stroke" strokeWidth={0.8} color="rgba(255,255,255,0.75)" opacity={glint} />
          </Group>
        ) : null}
        {snowing ? (
          art.snow ? (
            <>
              <Path path={art.snow} color="rgba(0,0,0,0.18)" transform={[{ translateY: 2 }]}>
                <BlurMask blur={3} style="normal" />
              </Path>
              <Path path={art.snow} color="#F4FAFB" />
            </>
          ) : null
        ) : (
          <>
            <Rect x={10} y={0} width={Math.max(0, width - 20)} height={2} color="rgba(255,255,255,0.9)" />
            {drips.map(([move, fade], i) => (
              <Group key={i} transform={move} opacity={fade}>
                <Circle cx={width * DRIPS[i]!} cy={26} r={2.4} color="#CFEFFF" />
                <Circle cx={width * DRIPS[i]! - 0.7} cy={25.2} r={0.8} color="#FFFFFF" />
              </Group>
            ))}
          </>
        )}
      </Group>
    </Canvas>
  );
}
