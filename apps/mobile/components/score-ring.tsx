import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { tone, useTheme, type Palette } from '../lib/theme';
import { Text } from './text';

const Arc = Animated.createAnimatedComponent(Circle);

export function scoreColor(p: Palette, value: number | null): string {
  if (value === null) return p.chev;
  return value >= 70 ? p.pos : value >= 50 ? tone(p, 'orange').fg : p.neg;
}

/** The score as a ring that fills from the top. The number sits in the middle. A dash stands in when there is no score yet. */
export function ScoreRing({ value, size = 76, stroke = 8, hidden }: { value: number | null; size?: number; stroke?: number; hidden?: boolean }) {
  const { p } = useTheme();
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fill, { toValue: (value ?? 0) / 100, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [fill, value]);
  const color = scoreColor(p, value);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={value === null ? 'No score yet' : `Score ${value} out of 100`}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={p.track} strokeWidth={stroke} fill="none" />
        <Arc
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${around} ${around}`}
          strokeDashoffset={fill.interpolate({ inputRange: [0, 1], outputRange: [around, 0] })}
        />
      </Svg>
      <Text testID="score.value" style={{ fontSize: size * 0.34, fontWeight: '800', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>
        {value === null ? '–' : hidden ? '••' : value}
      </Text>
    </View>
  );
}
