import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

/**
 * The lock screen's wall: a vault door seen straight on. A thin seam runs round the edge, and big dial rings with tick marks sit behind the mark.
 * Drawn in one ink colour at low strength, so it stays quiet behind the text.
 */
export function LockBackdrop({
  ink,
  fill,
  spin,
  idle,
  size,
}: {
  /** The door's true size, where it is not the window the page sees. */ size?: { width: number; height: number } | undefined;
  ink: string;
  fill: string;
  /** True while the door stands locked: the tick ring creeps round, one tick every few seconds. */ idle?: boolean;
  /** Turns the tick ring like a dial, as a rotation such as '-140deg'. */ spin?: Animated.AnimatedInterpolation<string> | undefined;
}) {
  const win = useWindowDimensions();
  const w = size?.width ?? win.width;
  const h = size?.height ?? win.height;
  const creep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!idle) return;
    creep.setValue(0);
    // 72 ticks sit 5 degrees apart, so the ring looks the same at every step and a restart never shows
    const loop = Animated.loop(Animated.timing(creep, { toValue: 1, duration: 5200, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [idle, creep]);
  const turn = spin ?? (idle ? creep.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '5deg'] }) : undefined);
  const cx = w / 2;
  const cy = h * 0.4;
  const tickR = w * 0.62;
  // Tick length is the stroke width, the gaps come from the dash pattern: 72 ticks round the ring.
  const circ = 2 * Math.PI * tickR;
  const box = tickR * 2 + 16;
  const dash = `2 ${(circ / 72 - 2).toFixed(2)}`;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: fill }}>
      <Svg width={w} height={h}>
        <Rect x={14} y={14} width={w - 28} height={h - 28} rx={34} fill="none" stroke={ink} strokeOpacity={0.14} strokeWidth={1.5} />
        <Circle cx={cx} cy={cy} r={w * 0.95} fill="none" stroke={ink} strokeOpacity={0.05} strokeWidth={1.5} />
        <Circle cx={cx} cy={cy} r={w * 0.78} fill="none" stroke={ink} strokeOpacity={0.08} strokeWidth={1.5} />
        <Circle cx={cx} cy={cy} r={w * 0.5} fill="none" stroke={ink} strokeOpacity={0.1} strokeWidth={1.5} />
        <Circle cx={cx} cy={cy} r={w * 0.36} fill="none" stroke={ink} strokeOpacity={0.07} strokeWidth={1.5} />
      </Svg>
      <Animated.View style={{ position: 'absolute', left: cx - box / 2, top: cy - box / 2, width: box, height: box, ...(turn ? { transform: [{ rotate: turn }] } : {}) }}>
        <Svg width={box} height={box}>
          <Circle cx={box / 2} cy={box / 2} r={tickR} fill="none" stroke={ink} strokeOpacity={0.2} strokeWidth={14} strokeDasharray={dash} />
        </Svg>
      </Animated.View>
    </View>
  );
}
