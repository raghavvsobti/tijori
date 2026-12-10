import { useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import { Icon } from './ui';
import { Text } from './text';
import Svg, { Circle, Defs, G, LinearGradient, Line, Path, Stop } from 'react-native-svg';
import { barPath, donutSlice, barsLayout, donutArcs, hitDonut, hitPoint, hitSlot, lineLayout, pairLayout, sharePct, tipLeft } from '../lib/chart-geom';
import { swipeGuard } from '../lib/swipe';
import { tone, useTheme, type Tone } from '../lib/theme';
import { BLEED, withAlpha, type BarsDraw, type ChartRenderers, type DonutDraw, type LineDraw, type PairDraw } from './chart-draw';
import { SKIA_CHARTS } from './charts-skia';

/** Charts you can touch. Tap a part (or slide across bars and lines) to pick it: the rest fades back and a tip
 *  shows its name, value and share. Tap it again, or the empty space, to let go. The Basic design draws with SVG;
 *  the Modern design draws with Skia on the phone and grows each chart in. */

// ---------- SVG renderers (Basic, and Modern on the web) ----------

const dim = (selected: number, i: number) => (selected < 0 || selected === i ? 1 : 0.32);

function SvgDonut({ size, stroke, arcs, colors, track, selected }: DonutDraw) {
  const c = size / 2;
  const r = (size - stroke) / 2;
  const empty = arcs.every((a) => a.end <= a.start);
  return (
    <Svg width={size + BLEED * 2} height={size + BLEED * 2} style={{ margin: -BLEED }}>
      <G transform={`translate(${BLEED} ${BLEED})`}>
        {empty ? <Circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={stroke} /> : null}
        {arcs.map((a, i) => {
          const sl = donutSlice(size, stroke, a, selected === i);
          const color = colors[i] ?? '#888888';
          return sl ? <Path key={i} d={sl.d} fillRule="evenodd" fill={color} stroke={sl.inset ? color : 'none'} strokeWidth={sl.inset * 2} strokeLinejoin="round" opacity={dim(selected, i)} /> : null;
        })}
      </G>
    </Svg>
  );
}

function SvgBars({ width, height, bars, colors, sep, selected }: BarsDraw) {
  return (
    <Svg width={width + BLEED * 2} height={height + BLEED * 2} style={{ margin: -BLEED }}>
      <G transform={`translate(${BLEED} ${BLEED})`}>
        <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={sep} strokeWidth={1} />
        {bars.map((b, i) => {
          const d = barPath(b);
          return d ? <Path key={i} d={d} fill={colors[i] ?? colors[0] ?? '#888888'} opacity={dim(selected, i)} /> : null;
        })}
      </G>
    </Svg>
  );
}

function SvgPair({ width, height, a, b, colorA, colorB, sep, selected }: PairDraw) {
  return (
    <Svg width={width + BLEED * 2} height={height + BLEED * 2} style={{ margin: -BLEED }}>
      <G transform={`translate(${BLEED} ${BLEED})`}>
        <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={sep} strokeWidth={1} />
        {a.map((x, i) => {
          const d = barPath(x);
          return d ? <Path key={`a${i}`} d={d} fill={colorA} opacity={dim(selected, i)} /> : null;
        })}
        {b.map((x, i) => {
          const d = barPath(x);
          return d ? <Path key={`b${i}`} d={d} fill={colorB} opacity={dim(selected, i)} /> : null;
        })}
      </G>
    </Svg>
  );
}

function SvgLine({ width, height, layout, color, guide, card, selected }: LineDraw) {
  const pt = selected >= 0 ? layout.points[selected] : undefined;
  if (!layout.line) return null;
  return (
    <Svg width={width + BLEED * 2} height={height + BLEED * 2} style={{ margin: -BLEED }}>
      <G transform={`translate(${BLEED} ${BLEED})`}>
        <Defs>
          <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.22} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={layout.area} fill="url(#area)" />
        <Path d={layout.line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        {pt ? (
          <G>
            <Line x1={pt.x} y1={0} x2={pt.x} y2={height} stroke={guide} strokeWidth={1} />
            <Circle cx={pt.x} cy={pt.y} r={6} fill={card} />
            <Circle cx={pt.x} cy={pt.y} r={4} fill={color} />
          </G>
        ) : null}
      </G>
    </Svg>
  );
}

const SVG_CHARTS: ChartRenderers = { Donut: SvgDonut, Bars: SvgBars, Pair: SvgPair, Line: SvgLine };

function useRenderers(): ChartRenderers {
  const { p } = useTheme();
  return p.modern && SKIA_CHARTS ? SKIA_CHARTS : SVG_CHARTS;
}

// ---------- touch ----------

/**
 * Picks a part under the finger. A tap on the part already picked lets it go; a slide moves the pick along.
 * Vertical drags still scroll the page, and the tab swipe stays out of the way while a chart is touched.
 */
function usePick(pick: (x: number, y: number) => number, value?: number, onChange?: (i: number) => void) {
  const [own, setOwn] = useState(-1);
  const selected = value ?? own;
  const state = useRef({ selected: -1, before: -1, moved: false, pick, onChange });
  state.current.pick = pick;
  state.current.onChange = onChange;
  state.current.selected = selected;
  const set = (i: number) => {
    state.current.selected = i;
    setOwn(i);
    state.current.onChange?.(i);
  };
  const handlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onPanResponderGrant: (e) => {
          swipeGuard.inside = true;
          const s = state.current;
          s.before = s.selected;
          s.moved = false;
          set(s.pick(e.nativeEvent.locationX, e.nativeEvent.locationY));
        },
        onPanResponderMove: (e, g) => {
          const s = state.current;
          if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) s.moved = true;
          const i = s.pick(e.nativeEvent.locationX, e.nativeEvent.locationY);
          if (i >= 0 && i !== s.selected) set(i);
        },
        onPanResponderRelease: () => {
          swipeGuard.inside = false;
          const s = state.current;
          if (!s.moved && s.selected >= 0 && s.selected === s.before) set(-1);
        },
        onPanResponderTerminate: () => {
          swipeGuard.inside = false;
        },
      }).panHandlers,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return { selected, setSelected: set, handlers };
}

// ---------- tip ----------

export interface Tip {
  label: string;
  value: string;
  detail?: string | undefined;
  color?: string | undefined;
}

const TIP_W = 168;
const TIP_H = 46;

/** The strip above a bar or line chart: the picked part's tip, or a hint. */
function TipStrip({ tip, anchor, width, hint, testID }: { tip: Tip | null; anchor: number; width: number; hint: string; testID?: string | undefined }) {
  const { p } = useTheme();
  const w = Math.min(TIP_W, width);
  return (
    <View style={{ height: TIP_H + 6, width }}>
      {tip ? (
        <View
          testID={testID ? `${testID}.tip` : undefined}
          style={{
            position: 'absolute',
            left: tipLeft(anchor, w, width),
            width: w,
            height: TIP_H,
            borderRadius: p.modern ? 14 : 10,
            paddingHorizontal: 10,
            justifyContent: 'center',
            backgroundColor: p.toastBg,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 3,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {tip.color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tip.color }} /> : null}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: withAlpha(p.toastFg, 0.7) }}>
              {tip.label}
            </Text>
            {tip.detail ? (
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: p.toastLink }}>
                {tip.detail}
              </Text>
            ) : null}
          </View>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, fontWeight: '700', color: p.toastFg, fontVariant: ['tabular-nums'] }}>
            {tip.value}
          </Text>
        </View>
      ) : (
        <Text style={{ position: 'absolute', left: 0, right: 0, top: 14, textAlign: 'center', fontSize: 12, color: p.chev }}>{hint}</Text>
      )}
    </View>
  );
}

/** Axis labels under bars, in plain text so both renderers share them. The picked one is bold. */
function AxisLabels({ labels, slot, every, selected, width }: { labels: string[]; slot: number; every: number; selected: number; width: number }) {
  const { p } = useTheme();
  return (
    <View style={{ height: 18, width }}>
      {labels.map((l, i) =>
        i % every === 0 || i === labels.length - 1 || i === selected ? (
          <Text
            key={i}
            numberOfLines={1}
            style={{ position: 'absolute', left: i * slot + slot / 2 - 24, width: 48, top: 3, textAlign: 'center', fontSize: 10, fontWeight: i === selected ? '700' : '400', color: i === selected ? p.accent : p.sub }}
          >
            {l}
          </Text>
        ) : null,
      )}
    </View>
  );
}

const plain = (n: number) => n.toLocaleString();

// ---------- charts ----------

export interface DonutPart {
  minor: number;
  tone: Tone;
  label?: string;
  /** Shown in the tip; `format(minor)` when left out. */
  value?: string;
  /** Shown in the tip; the part's share when left out. */
  detail?: string;
}

/** Ring chart: one arc per part. A picked part shows its name, value and share in the hole (under the ring when it is small). */
/** Space round a donut for its picked slice to grow into. */
const DONUT_PAD = 12;

export function Donut({
  parts,
  size = 168,
  stroke = 22,
  center,
  format = plain,
  testID,
  selected: picked,
  onSelect,
}: {
  parts: DonutPart[];
  size?: number;
  stroke?: number;
  /** Shown in the hole while nothing is picked. */
  center?: ReactNode;
  format?: (minor: number) => string;
  testID?: string;
  /** Pass these to pick a part from outside, such as from a legend row. */
  selected?: number | undefined;
  onSelect?: ((i: number) => void) | undefined;
}): ReactElement {
  const { p } = useTheme();
  const R = useRenderers();
  const values = parts.map((x) => x.minor);
  const arcs = useMemo(() => donutArcs(values), [values.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  const { selected, handlers } = usePick((x, y) => hitDonut(x, y, size, stroke, arcs), picked, onSelect);
  const part = selected >= 0 ? parts[selected] : undefined;
  const color = part ? tone(p, part.tone).fg : undefined;
  const big = size >= 140;
  const tipBody = part ? (
    <>
      {part.label ? (
        <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub, maxWidth: size - stroke * 2 - 8, textAlign: 'center' }}>
          {part.label}
        </Text>
      ) : null}
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: big ? 18 : 15, fontWeight: '700', color: p.text, maxWidth: big ? size - stroke * 2 - 8 : undefined, fontVariant: ['tabular-nums'] }}>
        {part.value ?? format(part.minor)}
      </Text>
      <Text style={{ fontSize: 12, fontWeight: '700', color }}>{part.detail ?? sharePct(part.minor, total)}</Text>
    </>
  ) : null;
  return (
    // The padding keeps a picked slice's pop and glow inside the chart's own space.
    <View testID={testID} style={{ alignItems: 'center', padding: DONUT_PAD }}>
      <View style={{ width: size, height: size }} {...handlers}>
        <View pointerEvents="none">
          <R.Donut size={size} stroke={stroke} arcs={arcs} colors={parts.map((x) => tone(p, x.tone).fg)} track={p.track} selected={selected} dataKey={values.join(',')} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          {big && part ? tipBody : !part ? center : null}
        </View>
      </View>
      {!big && part ? (
        <View testID={testID ? `${testID}.tip` : undefined} style={{ alignItems: 'center', marginTop: 6 }}>
          {tipBody}
        </View>
      ) : null}
    </View>
  );
}

/** Smooth area line of values over time. Touch and slide to read any point. */
export function TrendLine({ values, width, height = 90, color, labels, format = plain, testID }: { values: number[]; width: number; height?: number; color: string; labels?: string[]; format?: (n: number) => string; testID?: string }) {
  const { p } = useTheme();
  const R = useRenderers();
  const layout = useMemo(() => lineLayout(values, width, height), [values.join(','), width, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const { selected, handlers } = usePick((x) => hitPoint(x, width, values.length));
  if (values.length === 0) return <View style={{ height }} />;
  const i = Math.min(selected, values.length - 1);
  const first = values[0]!;
  const tip: Tip | null =
    i >= 0
      ? {
          label: labels?.[i] ?? `Point ${i + 1}`,
          value: format(values[i]!),
          ...(first ? { detail: `${values[i]! >= first ? '+' : ''}${(((values[i]! - first) / Math.abs(first)) * 100).toFixed(1)}%` } : {}),
          color,
        }
      : null;
  const pt = i >= 0 ? layout.points[Math.min(i, layout.points.length - 1)] : undefined;
  return (
    <View testID={testID} style={{ width }}>
      <TipStrip tip={tip} anchor={pt?.x ?? 0} width={width} hint="Touch and slide to read the line" testID={testID} />
      <View style={{ width, height }} {...handlers}>
        <View pointerEvents="none">
          <R.Line width={width} height={height} layout={layout} color={color} guide={p.line} card={p.card} selected={i} dataKey={`${values.length}:${values[0]}:${values[values.length - 1]}`} />
        </View>
      </View>
    </View>
  );
}

/** Bar chart with rounded tops. Labels show under every `every`-th bar; tap or slide to read one. */
export function Bars({
  values,
  labels,
  width,
  height = 140,
  color,
  colors,
  every = 1,
  tipLabels,
  details,
  format = plain,
  testID,
}: {
  values: number[];
  labels: string[];
  width: number;
  height?: number;
  color: string;
  /** One colour per bar; `color` for any left out. */
  colors?: string[];
  every?: number;
  /** Full names for the tip, when the axis labels are short. */
  tipLabels?: string[];
  details?: string[];
  format?: (n: number) => string;
  testID?: string;
}) {
  const { p } = useTheme();
  const R = useRenderers();
  const chartH = height - 18;
  const layout = useMemo(() => barsLayout(values, width, chartH), [values.join(','), width, chartH]); // eslint-disable-line react-hooks/exhaustive-deps
  const { selected, handlers } = usePick((x) => hitSlot(x, layout.slot, values.length));
  const i = selected < values.length ? selected : -1;
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  const barColors = values.map((_, k) => colors?.[k] ?? color);
  const tip: Tip | null = i >= 0 ? { label: tipLabels?.[i] ?? labels[i] ?? '', value: format(values[i]!), detail: details?.[i] ?? sharePct(values[i]!, total), color: barColors[i] } : null;
  return (
    <View testID={testID} style={{ width }}>
      <TipStrip tip={tip} anchor={i >= 0 ? i * layout.slot + layout.slot / 2 : 0} width={width} hint="Tap or slide across the bars" testID={testID} />
      <View style={{ width, height: chartH }} {...handlers}>
        <View pointerEvents="none">
          <R.Bars width={width} height={chartH} bars={layout.bars} colors={barColors} sep={p.sep} selected={i} dataKey={values.join(',')} />
        </View>
      </View>
      <AxisLabels labels={labels} slot={layout.slot} every={every} selected={i} width={width} />
    </View>
  );
}

/** Two bars per group side by side, like "invested" and "would've become". Tap a group for both values. */
export function PairBars({
  groups,
  width,
  height = 180,
  colorA,
  colorB,
  names = ['First', 'Second'],
  format = plain,
  testID,
}: {
  groups: { label: string; a: number; b: number }[];
  width: number;
  height?: number;
  colorA: string;
  colorB: string;
  names?: [string, string];
  format?: (n: number) => string;
  testID?: string;
}) {
  const { p } = useTheme();
  const R = useRenderers();
  const chartH = height - 20;
  const layout = useMemo(() => pairLayout(groups, width, chartH), [JSON.stringify(groups), width, chartH]); // eslint-disable-line react-hooks/exhaustive-deps
  const { selected, handlers } = usePick((x) => hitSlot(x, layout.slot, groups.length));
  const i = selected < groups.length ? selected : -1;
  const g = i >= 0 ? groups[i] : undefined;
  const tip: Tip | null = g ? { label: `${g.label} · ${names[0]} ${format(g.a)}`, value: `${names[1]} ${format(g.b)}`, ...(g.a ? { detail: `${g.b >= g.a ? '+' : ''}${(((g.b - g.a) / g.a) * 100).toFixed(0)}%` } : {}), color: colorB } : null;
  return (
    <View testID={testID} style={{ width }}>
      <TipStrip tip={tip} anchor={i >= 0 ? i * layout.slot + layout.slot / 2 : 0} width={width} hint="Tap a year to compare" testID={testID} />
      <View style={{ width, height: chartH }} {...handlers}>
        <View pointerEvents="none">
          <R.Pair width={width} height={chartH} a={layout.a} b={layout.b} colorA={colorA} colorB={colorB} sep={p.sep} selected={i} dataKey={JSON.stringify(groups)} />
        </View>
      </View>
      <AxisLabels labels={groups.map((x) => x.label)} slot={layout.slot} every={1} selected={i} width={width} />
    </View>
  );
}

/**
 * One row of a donut's legend. A tap picks its slice in the donut, a second tap lets go
 * (or runs `onOpen`, when the row leads somewhere). The picked row gets a soft fill and the others fade back, like the slices.
 */
export function LegendRow({
  color,
  label,
  share,
  value,
  valueColor,
  picked,
  on,
  onPick,
  onOpen,
  compact,
  testID,
}: {
  color: string;
  label: string;
  share?: string;
  value?: string;
  valueColor?: string;
  /** Which slice is picked right now, -1 for none. */
  picked: number;
  /** This row's slice. */
  on: number;
  onPick: (i: number) => void;
  onOpen?: () => void;
  compact?: boolean;
  testID?: string;
}) {
  const { p } = useTheme();
  const me = on >= 0 && picked === on;
  const faded = picked >= 0 && !me;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: me }}
      onPress={() => (me ? (onOpen ? onOpen() : onPick(-1)) : on >= 0 ? onPick(on) : onOpen?.())}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: compact ? 8 : 10,
        marginHorizontal: compact ? -6 : -10,
        paddingHorizontal: compact ? 6 : 10,
        paddingVertical: compact ? 3 : 6,
        borderRadius: 10,
        backgroundColor: me ? p.fill : 'transparent',
        opacity: faded ? 0.45 : 1,
      }}
    >
      <View style={{ width: me ? 12 : 10, height: me ? 12 : 10, borderRadius: 6, backgroundColor: color }} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: compact ? 13 : 15, fontWeight: me ? '700' : '400', color: p.text }}>
        {label}
      </Text>
      {share !== undefined ? <Text style={{ fontSize: 13, color: p.sub, minWidth: compact ? 0 : 40, textAlign: 'right' }}>{share}</Text> : null}
      {value !== undefined ? <Text style={{ fontSize: 15, fontWeight: '600', color: valueColor ?? p.text, minWidth: 96, textAlign: 'right' }}>{value}</Text> : null}
      {me && onOpen ? <Icon name="chevron" size={14} color={p.sub} /> : null}
    </Pressable>
  );
}
