import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { Easing, runOnJS, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';

const SECONDS = 2.8;
const COLORS = ['#FF3B3B', '#FFD166', '#4ADE80', '#60A5FA', '#B08BFF', '#FF8AC6', '#FFFFFF'];

/** A burst of confetti across the screen, drawn in one Skia picture a frame. Touches pass through. Calls `onDone` when it has fallen. */
export function Confetti({ burst, onDone, colors = COLORS }: { burst: number; onDone: () => void; colors?: string[] }) {
  const { width: W, height: H } = useWindowDimensions();
  const t = useSharedValue(0);
  const bits = useMemo(() => {
    let x = 17 + burst;
    const r = () => {
      x = (x * 9301 + 49297) % 233280;
      return x / 233280;
    };
    return Array.from({ length: 110 }, (_, i) => ({
      x0: W * (0.2 + 0.6 * r()),
      y0: H * 0.18,
      vx: (r() - 0.5) * W * 1.3,
      vy: -(H * (0.35 + 0.55 * r())),
      rot: r() * 6.28,
      vr: (r() - 0.5) * 14,
      w: 6 + r() * 6,
      h: 9 + r() * 9,
      color: colors[i % colors.length]!,
    }));
  }, [W, H, burst, colors]);
  useEffect(() => {
    t.value = 0;
    t.value = withTiming(1, { duration: SECONDS * 1000, easing: Easing.linear }, (done) => {
      if (done) runOnJS(onDone)();
    });
  }, [burst, onDone, t]);
  const picture = useDerivedValue(() =>
    createPicture((canvas) => {
      const T = t.value * SECONDS;
      const fade = t.value < 0.75 ? 1 : 1 - (t.value - 0.75) / 0.25;
      const g = H * 1.5;
      const paint = Skia.Paint();
      for (const b of bits) {
        const x = b.x0 + b.vx * T * 0.45;
        const y = b.y0 + b.vy * T + 0.5 * g * T * T;
        if (y > H + 30) continue;
        paint.setColor(Skia.Color(b.color));
        paint.setAlphaf(fade);
        canvas.save();
        canvas.translate(x, y);
        canvas.rotate(((b.rot + b.vr * T) * 180) / Math.PI, 0, 0);
        // a flutter: the piece narrows as it turns
        const sx = Math.abs(Math.cos(b.vr * T * 0.7)) * 0.8 + 0.2;
        canvas.drawRect(Skia.XYWHRect((-b.w / 2) * sx, -b.h / 2, b.w * sx, b.h), paint);
        canvas.restore();
      }
    }),
  );
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Picture picture={picture} />
    </Canvas>
  );
}
