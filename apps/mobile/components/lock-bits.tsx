import { Circle, G, Path } from 'react-native-svg';

/** A slotted screw head, for use inside an Svg. Brass unless `steel`. `turn` is the angle of its slot, so no two need sit alike. */
export function Screw({ cx, cy, r = 2.4, turn = 30, steel = false }: { cx: number; cy: number; r?: number; turn?: number; steel?: boolean }) {
  const s = r * 0.7;
  return (
    <G>
      <Circle cx={cx + r * 0.15} cy={cy + r * 0.32} r={r * 1.08} fill="#000000" fillOpacity={0.32} />
      <Circle cx={cx} cy={cy} r={r} fill={steel ? '#B9BCB8' : '#CFA036'} />
      <Circle cx={cx} cy={cy} r={r * 0.89} fill="none" stroke={steel ? '#3D4040' : '#5A3F08'} strokeOpacity={0.7} strokeWidth={r * 0.22} />
      <Path d={`M${cx - s} ${cy}H${cx + s}`} stroke={steel ? '#2A2C2C' : '#3A2804'} strokeOpacity={0.85} strokeWidth={r * 0.34} strokeLinecap="round" transform={`rotate(${turn} ${cx} ${cy})`} />
      <Circle cx={cx - r * 0.36} cy={cy - r * 0.42} r={r * 0.26} fill="#FFFFFF" fillOpacity={0.6} />
    </G>
  );
}
