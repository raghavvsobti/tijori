import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { Easing, runOnJS, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';

const SECONDS = 4.6;
const COLORS = ['#FF3B3B', '#FFD166', '#4ADE80', '#60A5FA', '#B08BFF', '#FF8AC6', '#FFFFFF', '#F5C542'];

const shade = (hex: string, k: number) => {
  const n = (i: number) => Math.round(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) * k);
  return `rgb(${n(0)},${n(1)},${n(2)})`;
};

/**
 * Confetti shot from two cannons at the bottom corners. Each piece is thrown up fast, slowed by the air, then
 * drifts down at its own pace, swaying and tumbling: paper squares, round dots and curling ribbons, with a darker
 * back face as they flip. One Skia picture a frame. Touches pass through. Calls `onDone` when it has fallen.
 */
export function Confetti({ burst, onDone, colors = COLORS }: { burst: number; onDone: () => void; colors?: string[] }) {
  const { width: W, height: H } = useWindowDimensions();
  const t = useSharedValue(0);
  const bits = useMemo(() => {
    let x = 17 + burst;
    const r = () => {
      x = (x * 9301 + 49297) % 233280;
      return x / 233280;
    };
    return Array.from({ length: 170 }, (_, i) => {
      const left = i % 2 === 0;
      // aim up and toward the middle, in a cone
      const angle = (left ? -1 : 1) * (0.18 + r() * 0.62);
      const speed = H * (1.5 + r() * 1.5);
      const depth = 0.6 + r() * 0.8;
      const kind = i % 9 === 0 ? 2 : i % 4 === 0 ? 1 : 0;
      const c = colors[Math.floor(r() * colors.length)]!;
      return {
        x0: left ? -10 : W + 10,
        y0: H * (0.88 + r() * 0.1),
        vx: -Math.sin(angle) * speed * 0.55,
        vy: -Math.cos(angle) * speed,
        // air drag: light pieces slow sooner and fall slower
        k: 2.2 + r() * 1.6,
        g: H * (0.75 + r() * 0.5),
        delay: r() * 0.22,
        rot: r() * 6.28,
        vr: (r() - 0.5) * 9,
        flip: 5 + r() * 9,
        phase: r() * 6.28,
        sway: (8 + r() * 22) * depth,
        swayW: 1.6 + r() * 2.2,
        w: (7 + r() * 6) * depth,
        h: (10 + r() * 9) * depth,
        kind,
        front: Skia.Color(c),
        back: Skia.Color(shade(c, 0.62)),
      };
    });
  }, [W, H, burst, colors]);
  useEffect(() => {
    t.value = 0;
    t.value = withTiming(1, { duration: SECONDS * 1000, easing: Easing.linear }, (done) => {
      if (done) runOnJS(onDone)();
    });
  }, [burst, onDone, t]);
  const picture = useDerivedValue(() =>
    createPicture((canvas) => {
      const fade = t.value < 0.8 ? 1 : 1 - (t.value - 0.8) / 0.2;
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      for (const b of bits) {
        const T = t.value * SECONDS - b.delay;
        if (T <= 0) continue;
        const e = 1 - Math.exp(-b.k * T);
        const vt = b.g / b.k;
        // settled: how far the throw has died down, so sway only shows once the piece is drifting
        const x = b.x0 + (b.vx / b.k) * e + Math.sin(b.swayW * T + b.phase) * b.sway * e;
        const y = b.y0 + vt * T + ((b.vy - vt) / b.k) * e;
        if (y > H + 40) continue;
        const face = Math.cos(b.flip * T + b.phase);
        paint.setColor(face >= 0 ? b.front : b.back);
        paint.setAlphaf(fade);
        canvas.save();
        canvas.translate(x, y);
        canvas.rotate(((b.rot + b.vr * T) * 180) / Math.PI, 0, 0);
        const sx = Math.abs(face) * 0.9 + 0.1;
        if (b.kind === 1) {
          canvas.scale(sx, 1);
          canvas.drawCircle(0, 0, b.w * 0.5, paint);
        } else if (b.kind === 2) {
          // a ribbon: short links that curl along a wave
          const links = 7;
          const step = b.h * 0.42;
          for (let j = 0; j < links; j++) {
            const wob = Math.sin(b.flip * 0.6 * T + b.phase + j * 0.9);
            paint.setColor(wob >= 0 ? b.front : b.back);
            paint.setAlphaf(fade);
            canvas.drawRect(Skia.XYWHRect(wob * b.w * 0.5 - b.w * 0.2, j * step - (links * step) / 2, b.w * 0.4, step + 0.6), paint);
          }
        } else {
          canvas.drawRect(Skia.XYWHRect((-b.w / 2) * sx, -b.h / 2, b.w * sx, b.h), paint);
        }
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
