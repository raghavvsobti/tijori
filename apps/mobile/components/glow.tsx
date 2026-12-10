import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Web and tests: the hero gradient as plain SVG, without the drifting lights. glow.native.tsx draws the Skia version. */
export function HeroGlow({ width, height, colors, radius }: { width: number; height: number; colors: [string, string, string]; radius: number; active?: boolean; decor?: string }) {
  if (width <= 0 || height <= 0) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="0.55" stopColor={colors[1]} />
            <Stop offset="1" stopColor={colors[2]} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} rx={radius} fill="url(#hero)" />
      </Svg>
    </View>
  );
}

export function Backdrop(_: { width: number; colors: [string, string, string] }) {
  return null;
}
