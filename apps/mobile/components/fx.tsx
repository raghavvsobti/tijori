import { type StyleProp, type TextStyle } from 'react-native';
import { Text } from './text';

/** The web build and tests: the same parts as fx.native.tsx, drawn plainly or not at all. */
export const HAS_FX = false;

export function alpha(hex: string, a: number): string {
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgba(${n(0)},${n(1)},${n(2)},${a})`;
}

export function HeroFace(_: { width: number; height: number; color: string; radius: number; ink: string; accent: string; active?: boolean }) {
  return null;
}

export function GlowBar(_: { pct: number; color: string; track: string; height?: number }) {
  return null;
}

export function GlowRing(_: { pct: number; color: string; track: string; size?: number; stroke?: number; label: string; labelColor: string }) {
  return null;
}

export function RollingText({ text, style, testID }: { text: string; style: StyleProp<TextStyle>; testID?: string; shine?: string }) {
  return (
    <Text testID={testID} numberOfLines={1} adjustsFontSizeToFit style={style}>
      {text}
    </Text>
  );
}

export function EmptyArt(_: { color: string; accent: string; size?: number }) {
  return null;
}

export function GrainTitle(_: { text: string; size?: number; weight?: TextStyle['fontWeight']; color: string; accent: string; hug?: boolean; height?: number }) {
  return null;
}

export function PageBackdrop(_: { width: number; accent: string; ink: string; height?: number }) {
  return null;
}

export function GoldShelf(_: { bars: { key: string; pct: number }[]; width: number; wall: string }) {
  return null;
}
