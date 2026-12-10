import { useEffect } from 'react';
import { BlurMask, Canvas, Circle, Group, Line, LinearGradient, Path, vec } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { barPath, donutSlice, type Box } from '../lib/chart-geom';
import { withAlpha, type BarsDraw, type ChartRenderers, type DonutDraw, type LineDraw, type PairDraw, BLEED } from './chart-draw';

const SHIFT = [{ translateX: BLEED }, { translateY: BLEED }];

/** Skia renderers for the Modern design. Each chart grows in when its data changes; the picked part glows. */

function useGrow(key: string) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
  }, [key, t]);
  return t;
}

const dim = (selected: number, i: number) => (selected < 0 || selected === i ? 1 : 0.32);

function DonutSlice({ size, stroke, arc, color, selected, i, t }: { size: number; stroke: number; arc: DonutDraw['arcs'][number]; color: string; selected: number; i: number; t: ReturnType<typeof useGrow> }) {
  const on = selected === i;
  const sl = donutSlice(size, stroke, arc, on);
  const level = dim(selected, i);
  const opacity = useDerivedValue(() => t.value * level);
  if (!sl) return null;
  return (
    <Group opacity={opacity}>
      {on ? (
        <Path path={sl.d} fillType="evenOdd" color={withAlpha(color, 0.45)}>
          <BlurMask blur={10} style="normal" />
        </Path>
      ) : null}
      <Path path={sl.d} fillType="evenOdd" color={color} />
      {sl.inset ? <Path path={sl.d} style="stroke" strokeWidth={sl.inset * 2} strokeJoin="round" color={color} /> : null}
    </Group>
  );
}

function Donut({ size, stroke, arcs, colors, track, selected, dataKey }: DonutDraw) {
  const t = useGrow(dataKey);
  const c = size / 2;
  const r = (size - stroke) / 2;
  const empty = arcs.every((a) => a.end <= a.start);
  // Grows in: a slight turn and scale from the centre while the slices fade up.
  const transform = useDerivedValue(() => [{ rotate: (t.value - 1) * 0.5 }, { scale: 0.9 + 0.1 * t.value }]);
  return (
    <Canvas style={{ width: size + BLEED * 2, height: size + BLEED * 2, margin: -BLEED }}>
      <Group transform={SHIFT}>
        {empty ? <Circle cx={c} cy={c} r={r} style="stroke" strokeWidth={stroke} color={track} /> : null}
        <Group origin={vec(c, c)} transform={transform}>
          {arcs.map((a, i) => (
            <DonutSlice key={i} size={size} stroke={stroke} arc={a} color={colors[i] ?? '#888888'} selected={selected} i={i} t={t} />
          ))}
        </Group>
      </Group>
    </Canvas>
  );
}

function GrowingBars({ boxes, base, colors, selected, t }: { boxes: Box[]; base: number; colors: string[]; selected: number; t: ReturnType<typeof useGrow> }) {
  const transform = useDerivedValue(() => [{ scaleY: t.value }]);
  return (
    <Group origin={vec(0, base)} transform={transform}>
      {boxes.map((b, i) => {
        const d = barPath(b, 6);
        if (!d) return null;
        const color = colors[i] ?? colors[0] ?? '#888888';
        return (
          <Group key={i} opacity={dim(selected, i)}>
            {selected === i ? (
              <Path path={d} color={withAlpha(color, 0.5)}>
                <BlurMask blur={9} style="normal" />
              </Path>
            ) : null}
            <Path path={d}>
              <LinearGradient start={vec(0, b.y)} end={vec(0, b.y + b.h)} colors={[color, withAlpha(color, 0.55)]} />
            </Path>
          </Group>
        );
      })}
    </Group>
  );
}

function Bars({ width, height, bars, colors, sep, selected, dataKey }: BarsDraw) {
  const t = useGrow(dataKey);
  return (
    <Canvas style={{ width: width + BLEED * 2, height: height + BLEED * 2, margin: -BLEED }}>
      <Group transform={SHIFT}>
        <Line p1={vec(0, height - 0.5)} p2={vec(width, height - 0.5)} color={sep} strokeWidth={1} />
        <GrowingBars boxes={bars} base={height} colors={colors} selected={selected} t={t} />
      </Group>
    </Canvas>
  );
}

function Pair({ width, height, a, b, colorA, colorB, sep, selected, dataKey }: PairDraw) {
  const t = useGrow(dataKey);
  return (
    <Canvas style={{ width: width + BLEED * 2, height: height + BLEED * 2, margin: -BLEED }}>
      <Group transform={SHIFT}>
        <Line p1={vec(0, height - 0.5)} p2={vec(width, height - 0.5)} color={sep} strokeWidth={1} />
        <GrowingBars boxes={a} base={height} colors={[colorA]} selected={selected} t={t} />
        <GrowingBars boxes={b} base={height} colors={[colorB]} selected={selected} t={t} />
      </Group>
    </Canvas>
  );
}

function LineChart({ width, height, layout, color, guide, card, selected, dataKey }: LineDraw) {
  const t = useGrow(dataKey);
  const pt = selected >= 0 ? layout.points[selected] : undefined;
  if (!layout.line) return null;
  return (
    <Canvas style={{ width: width + BLEED * 2, height: height + BLEED * 2, margin: -BLEED }}>
      <Group transform={SHIFT}>
        <Path path={layout.area} opacity={t}>
          <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[withAlpha(color, 0.32), withAlpha(color, 0)]} />
        </Path>
        <Path path={layout.line} style="stroke" strokeWidth={2.6} strokeJoin="round" strokeCap="round" color={color} end={t} />
        {pt ? (
          <Group>
            <Line p1={vec(pt.x, 0)} p2={vec(pt.x, height)} color={guide} strokeWidth={1} />
            <Circle cx={pt.x} cy={pt.y} r={11} color={withAlpha(color, 0.25)} />
            <Circle cx={pt.x} cy={pt.y} r={6} color={card} />
            <Circle cx={pt.x} cy={pt.y} r={4} color={color} />
          </Group>
        ) : null}
      </Group>
    </Canvas>
  );
}

export const SKIA_CHARTS: ChartRenderers | null = { Donut, Bars, Pair, Line: LineChart };
