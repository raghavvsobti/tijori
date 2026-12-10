import type { ReactNode } from 'react';
import { Pressable, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from './text';

/** The web build and tests: the same parts as motion.native.tsx, without motion. */
export const HAS_MOTION = false;

export function Enter({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string | undefined }) {
  return (
    <View style={style} testID={testID}>
      {children}
    </View>
  );
}

export function PressScale({ children, style, scaleTo: _s, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children: ReactNode }) {
  return (
    <Pressable {...rest} style={style}>
      {children}
    </Pressable>
  );
}

export function SegmentThumb({ index, count, width, inset, radius, color }: { index: number; count: number; width: number; inset: number; radius: number; color: string }) {
  const seg = Math.max(0, (width - inset * 2) / Math.max(1, count));
  if (!seg) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: inset + index * seg, top: inset, bottom: inset, width: seg, borderRadius: radius, backgroundColor: color }} />;
}

export function Fill({ pct, color, radius }: { pct: number; color: string; radius: number }) {
  return <View style={{ width: `${pct}%`, height: '100%', borderRadius: radius, backgroundColor: color }} />;
}

export function CountUp({ value, format, style, testID }: { value: number; format: (n: number) => string; style?: StyleProp<TextStyle>; testID?: string; animate?: boolean }) {
  return (
    <Text testID={testID} numberOfLines={1} adjustsFontSizeToFit style={style}>
      {format(value)}
    </Text>
  );
}
