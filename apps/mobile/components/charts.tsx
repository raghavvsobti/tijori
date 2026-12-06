import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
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
