import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { tone, useTheme, type Tone } from '../lib/theme';

/** Ring chart: one arc per part, in the part's tone, with a small gap between arcs. */
export function Donut({ parts, size = 168, stroke = 22 }: { parts: { minor: number; tone: Tone }[]; size?: number; stroke?: number }) {
  const { p } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = parts.reduce((s, x) => s + Math.max(0, x.minor), 0);
  const gap = parts.length > 1 ? 2 : 0;
  let at = 0;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.track} strokeWidth={stroke} />
      {total > 0
        ? parts.map((x, i) => {
            const len = (Math.max(0, x.minor) / total) * c;
            const dash = Math.max(0, len - gap);
            const el = (
              <Circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={tone(p, x.tone).fg}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-at}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            at += len;
            return el;
          })
        : null}
    </Svg>
  );
}

/** Smooth area line of values over time; flat when there is one point. */
export function TrendLine({ values, width, height = 90, color }: { values: number[]; width: number; height?: number; color: string }) {
  if (values.length === 0) return <View style={{ height }} />;
  const pts = values.length === 1 ? [values[0]!, values[0]!] : values;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * width;
  const y = (v: number) => 6 + (1 - (v - min) / span) * (height - 12);
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.22} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#fill)" />
      <Path d={line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/** Simple bar chart with rounded tops. Labels show under every `every`-th bar. */
export function Bars({ values, labels, width, height = 140, color, every = 1 }: { values: number[]; labels: string[]; width: number; height?: number; color: string; every?: number }) {
  const { p } = useTheme();
  const n = Math.max(1, values.length);
  const max = Math.max(1, ...values);
  const slot = width / n;
  const bw = Math.max(2, Math.min(28, slot * 0.62));
  const chartH = height - 18;
  return (
    <Svg width={width} height={height}>
      <Path d={`M0 ${chartH + 0.5}H${width}`} stroke={p.sep} strokeWidth={1} />
      {values.map((v, i) => {
        const h = v > 0 ? Math.max(3, (v / max) * (chartH - 4)) : 0;
        const x = i * slot + (slot - bw) / 2;
        const r = Math.min(bw / 2, 4);
        return h > 0 ? <Path key={i} d={`M${x} ${chartH}V${chartH - h + r}Q${x} ${chartH - h} ${x + r} ${chartH - h}H${x + bw - r}Q${x + bw} ${chartH - h} ${x + bw} ${chartH - h + r}V${chartH}Z`} fill={color} /> : null;
      })}
      {labels.map((l, i) =>
        i % every === 0 || i === labels.length - 1 ? (
          <SvgText key={`t${i}`} x={i * slot + slot / 2} y={height - 3} fontSize={10} fill={p.sub} textAnchor="middle">
            {l}
          </SvgText>
        ) : null,
      )}
    </Svg>
  );
}

/** Two bars per group side by side, like "invested" and "would've become". */
export function PairBars({ groups, width, height = 180, colorA, colorB }: { groups: { label: string; a: number; b: number }[]; width: number; height?: number; colorA: string; colorB: string }) {
  const { p } = useTheme();
  const n = Math.max(1, groups.length);
  const max = Math.max(1, ...groups.map((g) => Math.max(g.a, g.b)));
  const slot = width / n;
  const bw = Math.max(3, Math.min(26, slot * 0.34));
  const chartH = height - 20;
  const bar = (x: number, v: number, color: string, key: string) => {
    const h = v > 0 ? Math.max(2, (v / max) * (chartH - 4)) : 0;
    const r = Math.min(bw / 2, 4);
    return h > 0 ? <Path key={key} d={`M${x} ${chartH}V${chartH - h + r}Q${x} ${chartH - h} ${x + r} ${chartH - h}H${x + bw - r}Q${x + bw} ${chartH - h} ${x + bw} ${chartH - h + r}V${chartH}Z`} fill={color} /> : null;
  };
  return (
    <Svg width={width} height={height}>
      <Path d={`M0 ${chartH + 0.5}H${width}`} stroke={p.sep} strokeWidth={1} />
      {groups.map((g, i) => {
        const x = i * slot + slot / 2 - bw - 1;
        return [bar(x, g.a, colorA, `a${i}`), bar(x + bw + 2, g.b, colorB, `b${i}`)];
      })}
      {groups.map((g, i) => (
        <SvgText key={`t${i}`} x={i * slot + slot / 2} y={height - 4} fontSize={11} fill={p.sub} textAnchor="middle">
          {g.label}
        </SvgText>
      ))}
    </Svg>
  );
}
