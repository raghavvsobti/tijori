import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

/** The hero card's face: one solid colour, a thin seam inset from the edge like a vault door, and dial ticks in the corner. */
export function HeroGlow({ width, height, colors, radius, ink }: { width: number; height: number; colors: [string, string, string]; radius: number; ink: string; active?: boolean; decor?: string }) {
  if (width <= 0 || height <= 0) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', backgroundColor: colors[0] }]}>
      <View style={{ position: 'absolute', left: 7, right: 7, top: 7, bottom: 7, borderRadius: radius - 6, borderWidth: 1.5, borderColor: ink, opacity: 0.14 }} />
      <Svg width={200} height={200} viewBox="0 0 200 200" style={{ position: 'absolute', right: -64, top: -64, opacity: 0.2 }}>
        <Circle cx={100} cy={100} r={92} fill="none" stroke={ink} strokeWidth={12} strokeDasharray="2 7.63" />
        <Circle cx={100} cy={100} r={60} fill="none" stroke={ink} strokeWidth={2} />
      </Svg>
    </View>
  );
}

export function Backdrop(_: { width: number; colors: [string, string, string] }) {
  return null;
}
