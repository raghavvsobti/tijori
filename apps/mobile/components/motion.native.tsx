import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from './text';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

/** Motion for the Modern design, on the phone. Everything runs on the UI thread; the web build and tests use motion.tsx instead. */
export const HAS_MOTION = true;

const SPRING = { damping: 18, stiffness: 260, mass: 0.6, reduceMotion: ReduceMotion.System };
/**
 * Slides and fades in once, when first shown.
 * Runs on opacity and translate only. A layout "entering" animation froze the card's height on Android,
 * so rows that arrived later (App lock, Unlock sound) were clipped.
 */
// Cards that appear together come in one after another: each waits a little longer than the one before it.
let lastEnter = 0;
let enterIndex = 0;
function enterDelay(): number {
  const now = Date.now();
  enterIndex = now - lastEnter < 120 ? Math.min(enterIndex + 1, 7) : 0;
  lastEnter = now;
  return enterIndex * 45;
}

export function Enter({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string | undefined }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(enterDelay(), withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }));
  }, [t]);
  const a = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * 18 }, { scale: 0.97 + 0.03 * t.value }] }));
  return (
    <Animated.View style={[style, a]} testID={testID}>
      {children}
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A Pressable that springs down a little under the finger. */
export function PressScale({ children, style, scaleTo = 0.96, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children: ReactNode }) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        s.value = withSpring(scaleTo, SPRING);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, SPRING);
        onPressOut?.(e);
      }}
      style={[style, a]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** The sliding highlight behind a segmented control's chosen option. */
export function SegmentThumb({ index, count, width, inset, radius, color }: { index: number; count: number; width: number; inset: number; radius: number; color: string }) {
  const seg = Math.max(0, (width - inset * 2) / Math.max(1, count));
  const x = useSharedValue(index * seg);
  const prevSeg = useRef(seg);
  useEffect(() => {
    // first measure: jump there; afterwards: spring
    x.value = prevSeg.current === 0 ? index * seg : withSpring(index * seg, SPRING);
    prevSeg.current = seg;
  }, [index, seg, x]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  if (!seg) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: inset, top: inset, bottom: inset, width: seg, borderRadius: radius, backgroundColor: color }, a]} />;
}

/** A progress fill that grows to `pct` (0 to 100). */
export function Fill({ pct, color, radius }: { pct: number; color: string; radius: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(pct, { duration: 600, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
  }, [pct, w]);
  const a = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return <Animated.View style={[{ height: '100%', borderRadius: radius, backgroundColor: color }, a]} />;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/** A number that counts up to `value` when it changes. Only this text redraws while it runs. */
export function CountUp({ value, format, style, testID, animate = true }: { value: number; format: (n: number) => string; style?: StyleProp<TextStyle>; testID?: string; animate?: boolean }) {
  const [shown, setShown] = useState(animate ? 0 : value);
  const from = useRef(animate ? 0 : value);
  useEffect(() => {
    if (!animate) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - t0) / 700);
      const v = t >= 1 ? value : Math.round(start + (value - start) * ease(t));
      setShown(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, animate]);
  return (
    <Text testID={testID} numberOfLines={1} adjustsFontSizeToFit style={style}>
      {format(shown)}
    </Text>
  );
}
