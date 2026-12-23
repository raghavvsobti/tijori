import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import { View } from 'react-native';
import { Canvas, Circle, DashPathEffect, FractalNoise, Group, LinearGradient, Paragraph, RadialGradient, Rect, RoundedRect, Skia, TextAlign, rect, rrect, useCanvasRef, vec } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { mix } from '../lib/theme';
import type { WrapSlide } from '../lib/wrap';
import { useSkiaFamily } from './skia-font.native';

export interface WrapCardHandle {
  /** The card as PNG bytes, for sharing. Null if it could not be drawn. */
  png: () => Uint8Array | null;
}

const RM = ReduceMotion.System;
const FACES = ['HankenGrotesk_400Regular', 'HankenGrotesk_600SemiBold', 'HankenGrotesk_800ExtraBold'] as const;
const rgba = (hex: string, a: number) => {
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgba(${n(0)},${n(1)},${n(2)},${a})`;
};

/**
 * One card of the month wrap, drawn whole in Skia so it can be shared as a picture: a lit plate in the theme's
 * colours, grain, a slow dial, glints, and the words set in Hanken Grotesk.
 */
export const WrapCard = forwardRef<WrapCardHandle, { slide: WrapSlide; index: number; count: number; width: number; height: number; plate: string; ink: string; accent: string; active: boolean }>(function WrapCard(
  { slide, index, count, width, height, plate, ink, accent, active },
  handle,
) {
  const ref = useCanvasRef();
  const fonts = useSkiaFamily('Hanken', FACES);
  useImperativeHandle(handle, () => ({
    png: () => {
      try {
        return ref.current?.makeImageSnapshot()?.encodeToBytes() ?? null;
      } catch {
        return null;
      }
    },
  }));

  const turn = useSharedValue(0);
  const pulse = useSharedValue(0);
  const enter = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(turn);
      cancelAnimation(pulse);
      enter.value = 0;
      return;
    }
    turn.value = withRepeat(withTiming(turn.value + 1, { duration: 40000, easing: Easing.linear, reduceMotion: RM }), -1);
    pulse.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin), reduceMotion: RM }), -1, true);
    enter.value = withDelay(120, withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic), reduceMotion: RM }));
    return () => {
      cancelAnimation(turn);
      cancelAnimation(pulse);
    };
  }, [active, turn, pulse, enter]);

  const pad = 26;
  const inner = width - pad * 2;
  const text = useMemo(() => {
    if (!fonts || inner <= 0) return null;
    const make = (s: string, size: number, weight: number, color: string, spacing = 0, height = 1.15) => {
      const para = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left }, fonts)
        .pushStyle({ color: Skia.Color(color), fontFamilies: ['Hanken'], fontSize: size, fontStyle: { weight }, letterSpacing: spacing, heightMultiplier: height })
        .addText(s)
        .pop()
        .build();
      para.layout(inner);
      return para;
    };
    // the big line shrinks until it fits in three lines
    let size = 54;
    let big = make(slide.big, size, 800, ink, -1.2, 1.05);
    while (size > 28 && big.getHeight() > size * 1.05 * 3 + 2) {
      size -= 4;
      big = make(slide.big, size, 800, ink, -1, 1.05);
    }
    return {
      eyebrow: make(slide.eyebrow.toUpperCase(), 13, 600, rgba(ink, 0.72), 1.4),
      big,
      line: make(slide.line, 18, 400, rgba(ink, 0.86), 0, 1.3),
      brand: make('TIJORI', 12, 800, rgba(ink, 0.6), 3),
      page: make(`${index + 1} / ${count}`, 12, 600, rgba(ink, 0.6), 1),
    };
  }, [fonts, inner, slide, ink, index, count]);

  const dial = vec(width - 30, 44);
  const spin = useDerivedValue(() => [{ rotate: turn.value * Math.PI * 2 }]);
  const words = useDerivedValue(() => [{ translateY: (1 - enter.value) * 22 }]);
  const glintA = useDerivedValue(() => 0.25 + 0.75 * pulse.value);
  const glintB = useDerivedValue(() => 1 - 0.75 * pulse.value);
  const clip = useMemo(() => rrect(rect(0, 0, width, height), 28, 28), [width, height]);
  // each card leans its light a different way
  const lean = index % 3;
  const bigY = text ? height * 0.36 : 0;

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`${slide.eyebrow}. ${slide.big}. ${slide.line}`} style={{ width, height }}>
      <Canvas ref={ref} style={{ width, height }}>
        <Group clip={clip}>
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient start={vec(lean === 1 ? width : 0, 0)} end={vec(lean === 1 ? 0 : width, height)} colors={[mix(plate, '#FFFFFF', 0.14), plate, mix(plate, '#000000', 0.34)]} positions={[0, 0.42, 1]} />
          </Rect>
          <Circle cx={lean === 2 ? width : 0} cy={height} r={width * 0.9}>
            <RadialGradient c={vec(lean === 2 ? width : 0, height)} r={width * 0.9} colors={[rgba(accent, 0.34), rgba(accent, 0)]} />
          </Circle>
          <Circle cx={width * 0.2} cy={0} r={width * 0.7}>
            <RadialGradient c={vec(width * 0.2, 0)} r={width * 0.7} colors={[rgba(ink, 0.14), rgba(ink, 0)]} />
          </Circle>
          <Group origin={dial} transform={spin} opacity={0.24}>
            <Circle cx={dial.x} cy={dial.y} r={118} style="stroke" strokeWidth={14} color={ink}>
              <DashPathEffect intervals={[2, 8.3]} />
            </Circle>
            <Circle cx={dial.x} cy={dial.y} r={82} style="stroke" strokeWidth={2} color={ink} />
          </Group>
          <Rect x={0} y={0} width={width} height={height} blendMode="softLight" opacity={0.22}>
            <FractalNoise freqX={0.8} freqY={0.8} octaves={2} />
          </Rect>
          <Circle cx={width * 0.16} cy={height * 0.24} r={3} color={accent} opacity={glintA} />
          <Circle cx={width * 0.78} cy={height * 0.72} r={4} color={accent} opacity={glintB} />
          <Circle cx={width * 0.62} cy={height * 0.2} r={2} color={ink} opacity={glintB} />
          <RoundedRect x={8} y={8} width={width - 16} height={height - 16} r={22} style="stroke" strokeWidth={1.5} color={rgba(ink, 0.16)} />
          {text ? (
            <>
              <Paragraph paragraph={text.eyebrow} x={pad} y={bigY - 30} width={inner} />
              <Group transform={words} opacity={enter}>
                <Paragraph paragraph={text.big} x={pad} y={bigY} width={inner} />
                <Rect x={pad} y={bigY + text.big.getHeight() + 14} width={44} height={4} color={accent} />
                <Paragraph paragraph={text.line} x={pad} y={bigY + text.big.getHeight() + 32} width={inner} />
              </Group>
              <Paragraph paragraph={text.brand} x={pad} y={height - pad - 14} width={inner} />
              <Paragraph paragraph={text.page} x={width - pad - 60} y={height - pad - 14} width={60} />
            </>
          ) : null}
        </Group>
      </Canvas>
    </View>
  );
});
