import { useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { BlurMask, Canvas, Circle, DashPathEffect, FractalNoise, Group, LinearGradient, Mask, Paint, Path, RadialGradient, Rect, RoundedRect, Skia, Text as SkText, rect, rrect, vec, type SkFont } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { mix, useTheme } from '../lib/theme';
import { familyFor, Text } from './text';
import { useSkiaFont } from './skia-font.native';

/** Skia drawing for the themed designs, on the phone. The web build and tests use fx.tsx, which draws nothing. */
export const HAS_FX = true;

const OUT = Easing.out(Easing.cubic);
const RM = ReduceMotion.System;

const hex = (c: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback);

/** `#RRGGBB` with an alpha. */
export function alpha(hex: string, a: number): string {
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgba(${n(0)},${n(1)},${n(2)},${a})`;
}

/** The hero card's face: lit gradient, a vault seam, a slow dial in the corner and a light sweep now and then. */
export function HeroFace({ width, height, color, radius, ink, accent, active = true }: { width: number; height: number; color: string; radius: number; ink: string; accent: string; active?: boolean }) {
  const sweep = useSharedValue(0);
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(sweep);
      cancelAnimation(turn);
      return;
    }
    sweep.value = 0;
    sweep.value = withRepeat(withSequence(withDelay(900, withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad), reduceMotion: RM })), withDelay(4200, withTiming(0, { duration: 0, reduceMotion: RM }))), -1);
    turn.value = withRepeat(withTiming(turn.value + 1, { duration: 70000, easing: Easing.linear, reduceMotion: RM }), -1);
    return () => {
      cancelAnimation(sweep);
      cancelAnimation(turn);
    };
  }, [active, sweep, turn]);
  const band = Math.max(60, width * 0.3);
  const sweepMove = useDerivedValue(() => [{ translateX: -band * 1.5 + sweep.value * (width + band * 3) }, { skewX: -0.35 }]);
  const dialSpin = useDerivedValue(() => [{ rotate: turn.value * Math.PI * 2 }]);
  const clip = useMemo(() => rrect(rect(0, 0, width, height), radius, radius), [width, height, radius]);
  if (width <= 0 || height <= 0) return null;
  const dial = vec(width - 36, 36);
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Group clip={clip}>
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient start={vec(0, 0)} end={vec(width, height)} colors={[mix(color, '#FFFFFF', 0.12), color, mix(color, '#000000', 0.26)]} positions={[0, 0.45, 1]} />
        </Rect>
        <Circle cx={width * 0.12} cy={-10} r={width * 0.75}>
          <RadialGradient c={vec(width * 0.12, -10)} r={width * 0.75} colors={[alpha(ink, 0.16), alpha(ink, 0)]} />
        </Circle>
        <Circle cx={width} cy={height} r={width * 0.55}>
          <RadialGradient c={vec(width, height)} r={width * 0.55} colors={[alpha(accent, 0.2), alpha(accent, 0)]} />
        </Circle>
        <Group origin={dial} transform={dialSpin} opacity={0.22}>
          <Circle cx={dial.x} cy={dial.y} r={92} style="stroke" strokeWidth={12} color={ink}>
            <DashPathEffect intervals={[2, 7.63]} />
          </Circle>
          <Circle cx={dial.x} cy={dial.y} r={60} style="stroke" strokeWidth={2} color={ink} />
        </Group>
        <Group transform={sweepMove}>
          <Rect x={0} y={-20} width={band} height={height + 40}>
            <LinearGradient start={vec(0, 0)} end={vec(band, 0)} colors={[alpha(ink, 0), alpha(ink, 0.13), alpha(ink, 0)]} />
          </Rect>
        </Group>
        <RoundedRect x={7} y={7} width={width - 14} height={height - 14} r={Math.max(0, radius - 6)} style="stroke" strokeWidth={1.5} color={alpha(ink, 0.14)} />
      </Group>
    </Canvas>
  );
}

const BAR_BLEED = 6;

/** A progress bar that grows, glows in its own colour and takes one glint of light when it lands. */
export function GlowBar({ pct, color: given, track, height = 8 }: { pct: number; color: string; track: string; height?: number }) {
  const color = hex(given, '#8A8A8E');
  const [width, setWidth] = useState(0);
  const t = useSharedValue(0);
  const glint = useSharedValue(0);
  const share = Math.max(0, Math.min(pct, 100)) / 100;
  useEffect(() => {
    t.value = withTiming(share, { duration: 800, easing: OUT, reduceMotion: RM });
    glint.value = 0;
    glint.value = withDelay(650, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: RM }));
  }, [share, t, glint]);
  const fill = useDerivedValue(() => Math.max(height, width * t.value));
  const glintW = 28;
  const glintX = useDerivedValue(() => Math.max(0, glint.value * (fill.value - glintW)));
  const glintA = useDerivedValue(() => (fill.value > glintW * 1.5 ? Math.sin(glint.value * Math.PI) * 0.55 : 0));
  const r = height / 2;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={{ height }}>
      {width > 0 ? (
        <Canvas pointerEvents="none" style={{ width: width + BAR_BLEED * 2, height: height + BAR_BLEED * 2, margin: -BAR_BLEED }}>
          <Group transform={[{ translateX: BAR_BLEED }, { translateY: BAR_BLEED }]}>
            <RoundedRect x={0} y={0} width={width} height={height} r={r} color={track} />
            <RoundedRect x={0} y={1} width={fill} height={height} r={r} color={alpha(color, 0.55)}>
              <BlurMask blur={4} style="normal" />
            </RoundedRect>
            <RoundedRect x={0} y={0} width={fill} height={height} r={r}>
              <LinearGradient start={vec(0, 0)} end={vec(width, 0)} colors={[mix(color, '#000000', 0.12), color, mix(color, '#FFFFFF', 0.3)]} />
            </RoundedRect>
            <RoundedRect x={glintX} y={1} width={glintW} height={height - 2} r={r} opacity={glintA}>
              <LinearGradient start={vec(0, 0)} end={vec(glintW, 0)} colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)']} />
            </RoundedRect>
          </Group>
        </Canvas>
      ) : null}
    </View>
  );
}

/** A progress ring that draws itself, with a soft glow under the arc. The label sits in the middle. */
export function GlowRing({ pct, color: given, track, size = 56, stroke = 6, label, labelColor }: { pct: number; color: string; track: string; size?: number; stroke?: number; label: string; labelColor: string }) {
  const color = hex(given, '#8A8A8E');
  const share = Math.max(0, Math.min(pct, 100)) / 100;
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(share, { duration: 900, easing: OUT, reduceMotion: RM });
  }, [share, t]);
  const bleed = 6;
  const r = (size - stroke) / 2;
  const arc = useMemo(() => {
    return Skia.Path.MakeFromSVGString(`M ${size / 2} ${stroke / 2} A ${r} ${r} 0 1 1 ${size / 2 - 0.01} ${stroke / 2}`);
  }, [r, stroke, size]);
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Canvas pointerEvents="none" style={{ position: 'absolute', left: -bleed, top: -bleed, width: size + bleed * 2, height: size + bleed * 2 }}>
        <Group transform={[{ translateX: bleed }, { translateY: bleed }]}>
          <Circle cx={size / 2} cy={size / 2} r={r} style="stroke" strokeWidth={stroke} color={track} />
          {arc ? (
            <>
              <Path path={arc} style="stroke" strokeWidth={stroke} strokeCap="round" color={alpha(color, 0.6)} end={t}>
                <BlurMask blur={4} style="normal" />
              </Path>
              <Path path={arc} style="stroke" strokeWidth={stroke} strokeCap="round" end={t}>
                <LinearGradient start={vec(0, 0)} end={vec(size, size)} colors={[mix(color, '#FFFFFF', 0.3), color]} />
              </Path>
            </>
          ) : null}
        </Group>
      </Canvas>
      <Text style={{ fontSize: 13, fontWeight: '700', color: labelColor }}>{label}</Text>
    </View>
  );
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function Reel({ digit, x, line, base, font, order }: { digit: number; x: number; line: number; base: number; font: SkFont; order: number }) {
  const pos = useSharedValue(0);
  useEffect(() => {
    pos.value = withDelay(order * 45, withTiming(digit, { duration: 750, easing: OUT, reduceMotion: RM }));
  }, [digit, order, pos]);
  const move = useDerivedValue(() => [{ translateY: -pos.value * line }]);
  return (
    <Group transform={move}>
      {DIGITS.map((d, i) => (
        <SkText key={d} x={x} y={base + i * line} text={d} font={font} />
      ))}
    </Group>
  );
}

/**
 * A big amount drawn in Skia: every digit rolls to its place like a counter, then a glint of light crosses the number.
 * Screen readers get the plain text. Basic keeps ordinary text.
 */
export function RollingText({ text, style, testID, shine }: { text: string; style: StyleProp<TextStyle>; testID?: string; shine?: string }) {
  const { p } = useTheme();
  const flat = StyleSheet.flatten(style) ?? {};
  const size = (flat.fontSize ?? 34) * Math.min(1.3, PixelRatio.getFontScale());
  const color = typeof flat.color === 'string' && flat.color.startsWith('#') && flat.color.length === 7 ? flat.color : p.text;
  const spacing = flat.letterSpacing ?? 0;
  const font = useSkiaFont(familyFor(flat.fontWeight), size);
  const [width, setWidth] = useState(0);
  const sheen = useSharedValue(0);
  useEffect(() => {
    sheen.value = 0;
    sheen.value = withDelay(700, withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad), reduceMotion: RM }));
  }, [text, sheen]);

  const line = Math.ceil(size * 1.22);
  const laid = useMemo(() => {
    if (!font) return null;
    const w = (s: string) => font.getGlyphWidths(font.getGlyphIDs(s))[0] ?? 0;
    const digitW = Math.max(...DIGITS.map(w));
    const m = font.getMetrics();
    const base = (line - (m.descent - m.ascent)) / 2 - m.ascent;
    let x = 0;
    const chars = Array.from(text).map((ch) => {
      const isDigit = ch >= '0' && ch <= '9';
      const cw = isDigit ? digitW : w(ch);
      const at = { ch, isDigit, x: isDigit ? x + (digitW - w(ch)) / 2 : x, left: x, w: cw };
      x += cw + spacing;
      return at;
    });
    return { chars, total: Math.max(1, x - spacing), base, digitW };
  }, [font, text, spacing, line]);

  const total = laid?.total ?? 1;
  const k = width > 0 ? Math.min(1, width / total) : 1;
  const bandW = Math.max(40, total * 0.28);
  const start = useDerivedValue(() => ({ x: sheen.value * (total + bandW * 2) - bandW * 2, y: 0 }));
  // level, so a digit that is still rolling takes the light like the rest
  const end = useDerivedValue(() => ({ x: sheen.value * (total + bandW * 2) - bandW, y: 0 }));
  const glint = shine ?? mix(color, p.accent, 0.85);

  if (!p.modern) {
    return (
      <Text testID={testID} numberOfLines={1} adjustsFontSizeToFit style={style}>
        {text}
      </Text>
    );
  }
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={text} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: line, alignSelf: 'stretch' }}>
      {font && laid && width > 0 ? (
        <Canvas pointerEvents="none" style={{ width, height: line }}>
          {/* the gradient is the ink itself. It used to sit behind a mask layer, and a mask that failed took the whole number with it */}
          <Group transform={[{ translateY: (line * (1 - k)) / 2 }, { scale: k }]}>
            <LinearGradient start={start} end={end} colors={[color, glint, color]} />
            {laid.chars.map((c, i) => {
              const key = laid.chars.length - i;
              if (!c.isDigit) return <SkText key={key} x={c.x} y={laid.base} text={c.ch} font={font} />;
              return (
                <Group key={key} clip={rect(c.left, 0, c.w, line)}>
                  <Reel digit={Number(c.ch)} x={c.x} line={line} base={laid.base} font={font} order={i} />
                </Group>
              );
            })}
          </Group>
        </Canvas>
      ) : (
        // never an empty space where money goes: plain text until the drawn number is ready
        <Text numberOfLines={1} adjustsFontSizeToFit style={[style, { lineHeight: line }]}>
          {text}
        </Text>
      )}
    </View>
  );
}

/** A small moving picture for an empty list: a safe dial turning slowly, with two glints. */
export function EmptyArt({ color, accent, size = 72 }: { color: string; accent: string; size?: number }) {
  const turn = useSharedValue(0);
  const pulse = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(1, { duration: 24000, easing: Easing.linear, reduceMotion: RM }), -1);
    pulse.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin), reduceMotion: RM }), -1, true);
    return () => {
      cancelAnimation(turn);
      cancelAnimation(pulse);
    };
  }, [turn, pulse]);
  const c = size / 2;
  const spin = useDerivedValue(() => [{ rotate: turn.value * Math.PI * 2 }]);
  const a = useDerivedValue(() => 0.25 + 0.75 * pulse.value);
  const b = useDerivedValue(() => 1 - 0.75 * pulse.value);
  const ra = useDerivedValue(() => 1.5 + 1.8 * pulse.value);
  const rb = useDerivedValue(() => 3.3 - 1.8 * pulse.value);
  return (
    <Canvas pointerEvents="none" style={{ width: size, height: size }}>
      <Circle cx={c} cy={c} r={c * 0.9}>
        <RadialGradient c={vec(c, c)} r={c * 0.9} colors={[alpha(accent, 0.22), alpha(accent, 0)]} />
      </Circle>
      <Group origin={vec(c, c)} transform={spin}>
        <Circle cx={c} cy={c} r={c * 0.62} style="stroke" strokeWidth={5} color={alpha(color, 0.5)}>
          <DashPathEffect intervals={[1.5, 5]} />
        </Circle>
        <Rect x={c - 1.25} y={c - c * 0.42} width={2.5} height={c * 0.3} color={accent} />
      </Group>
      <Circle cx={c} cy={c} r={c * 0.44} style="stroke" strokeWidth={1.5} color={alpha(color, 0.55)} />
      <Circle cx={c} cy={c} r={4} color={accent} />
      <Circle cx={size * 0.86} cy={size * 0.2} r={ra} color={accent} opacity={a} />
      <Circle cx={size * 0.12} cy={size * 0.74} r={rb} color={accent} opacity={b} />
    </Canvas>
  );
}

/**
 * A screen title drawn in Skia: ink that fades toward the accent, a film grain over the letters, and one glint when it appears.
 * Screen readers get the plain text as a heading. `hug` makes it as wide as its text, for a centred sheet title.
 */
export function GrainTitle({
  text,
  size = 30,
  weight = '700',
  color: given,
  accent: givenAccent,
  hug = false,
  height,
}: {
  text: string;
  size?: number;
  weight?: TextStyle['fontWeight'];
  color: string;
  accent: string;
  hug?: boolean;
  height?: number;
}) {
  const color = hex(given, '#888888');
  const accent = hex(givenAccent, color);
  const px = size * Math.min(1.3, PixelRatio.getFontScale());
  const font = useSkiaFont(familyFor(weight), px);
  const [width, setWidth] = useState(0);
  const line = height ?? Math.ceil(px * 1.2);
  const sheen = useSharedValue(0);
  useEffect(() => {
    sheen.value = 0;
    sheen.value = withDelay(350, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad), reduceMotion: RM }));
  }, [text, sheen]);
  const laid = useMemo(() => {
    if (!font) return null;
    const m = font.getMetrics();
    const spacing = -px * 0.016;
    let x = 0;
    const chars = Array.from(text).map((ch) => {
      const at = { ch, x };
      x += (font.getGlyphWidths(font.getGlyphIDs(ch))[0] ?? 0) + spacing;
      return at;
    });
    return { chars, total: Math.max(1, x - spacing), base: (line - (m.descent - m.ascent)) / 2 - m.ascent };
  }, [font, text, px, line]);
  const total = laid?.total ?? 1;
  const box = hug ? Math.ceil(total) : width;
  const k = box > 0 ? Math.min(1, box / total) : 1;
  const band = Math.max(36, total * 0.3);
  const start = useDerivedValue(() => ({ x: sheen.value * (total + band * 2) - band * 2, y: 0 }));
  const end = useDerivedValue(() => ({ x: sheen.value * (total + band * 2) - band, y: line }));
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={text}
      onLayout={hug ? undefined : (e) => setWidth(e.nativeEvent.layout.width)}
      style={hug ? { height: line, width: laid ? box : undefined } : { height: line, alignSelf: 'stretch' }}
    >
      {font && laid && box > 0 ? (
        <Canvas pointerEvents="none" style={{ width: box, height: line }}>
          <Group transform={[{ translateY: (line * (1 - k)) / 2 }, { scale: k }]}>
            {/* the letters themselves, then the grain and the glint over them. If the mask fails the title still reads */}
            <Group>
              <LinearGradient start={vec(0, 0)} end={vec(0, line)} colors={[color, mix(color, accent, 0.4)]} />
              {laid.chars.map((c, i) => (
                <SkText key={i} x={c.x} y={laid.base} text={c.ch} font={font} />
              ))}
            </Group>
            <Mask
              mask={
                <Group>
                  {laid.chars.map((c, i) => (
                    <SkText key={i} x={c.x} y={laid.base} text={c.ch} font={font} color="#FFFFFF" />
                  ))}
                </Group>
              }
            >
              <Rect x={0} y={0} width={total} height={line}>
                <LinearGradient start={vec(0, 0)} end={vec(0, line)} colors={[color, mix(color, accent, 0.4)]} />
              </Rect>
              <Rect x={0} y={0} width={total} height={line} blendMode="overlay" opacity={0.55}>
                <FractalNoise freqX={0.9} freqY={0.9} octaves={3} />
              </Rect>
              <Rect x={0} y={0} width={total} height={line}>
                <LinearGradient start={start} end={end} colors={[alpha(accent, 0), alpha(mix(accent, '#FFFFFF', 0.4), 0.9), alpha(accent, 0)]} />
              </Rect>
            </Mask>
          </Group>
        </Canvas>
      ) : (
        <Text numberOfLines={1} adjustsFontSizeToFit={!hug} style={{ fontSize: size, lineHeight: line, fontWeight: weight, letterSpacing: -size * 0.016, color }}>
          {text}
        </Text>
      )}
    </View>
  );
}

/** The page behind every screen: a soft glow of the accent from the top corner and a fine grain, fading out downward. Drawn once. */
export function PageBackdrop({ width, accent, ink, height = 380 }: { width: number; accent: string; ink: string; height?: number }) {
  if (width <= 0) return null;
  const a = hex(accent, '#888888');
  const i = hex(ink, '#888888');
  return (
    <Canvas pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      <Group layer={<Paint />}>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient c={vec(width * 0.1, 0)} r={width * 0.95} colors={[alpha(a, 0.13), alpha(a, 0)]} />
        </Rect>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient c={vec(width, height * 0.2)} r={width * 0.6} colors={[alpha(i, 0.05), alpha(i, 0)]} />
        </Rect>
        <Rect x={0} y={0} width={width} height={height} blendMode="softLight" opacity={0.16}>
          <FractalNoise freqX={0.75} freqY={0.75} octaves={2} />
        </Rect>
        {/* keep the top, fade everything to nothing by the bottom edge */}
        <Rect x={0} y={0} width={width} height={height} blendMode="dstIn">
          <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={['rgba(0,0,0,1)', 'rgba(0,0,0,0.6)', 'rgba(0,0,0,0)']} positions={[0, 0.45, 1]} />
        </Rect>
      </Group>
    </Canvas>
  );
}

const GOLD = ['#FFF1B0', '#F5C542', '#B8860B'];

function Ingot({ x, y, w, h, pct, order, clock }: { x: number; y: number; w: number; h: number; pct: number; order: number; clock: SharedValue<number> }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(200 + order * 140, withTiming(Math.max(0, Math.min(100, pct)) / 100, { duration: 1100, easing: OUT, reduceMotion: RM }));
  }, [pct, order, t]);
  const slope = w * 0.1;
  const top = h * 0.26;
  const body = useMemo(() => Skia.Path.MakeFromSVGString(`M ${x + slope} ${y} L ${x + w - slope} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`), [x, y, w, h, slope]);
  const lid = useMemo(() => Skia.Path.MakeFromSVGString(`M ${x + slope} ${y} L ${x + w - slope} ${y} L ${x + w - slope * 0.72} ${y + top} L ${x + slope * 0.72} ${y + top} Z`), [x, y, w, slope, top]);
  // the gold rises from the bottom of the mould as the goal fills
  const cast = useDerivedValue(() => rect(x, y + h * (1 - t.value), w, h * t.value));
  const glintX = useDerivedValue(() => [{ translateX: x - w + ((clock.value + order * 0.17) % 1) * w * 3 }, { skewX: -0.4 }]);
  if (!body || !lid) return null;
  return (
    <Group>
      <Path path={body} color="rgba(255,255,255,0.06)" />
      <Path path={body} style="stroke" strokeWidth={1} color="rgba(255,255,255,0.16)" />
      <Group clip={cast}>
        <Path path={body} color="rgba(245,197,66,0.5)">
          <BlurMask blur={8} style="outer" />
        </Path>
        <Path path={body}>
          <LinearGradient start={vec(x, y)} end={vec(x, y + h)} colors={GOLD} />
        </Path>
        <Path path={lid} color="rgba(255,255,255,0.38)" />
        <Group clip={body}>
          <Group transform={glintX}>
            <Rect x={0} y={y - 4} width={w * 0.28} height={h + 8}>
              <LinearGradient start={vec(0, 0)} end={vec(w * 0.28, 0)} colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.7)', 'rgba(255,255,255,0)']} />
            </Rect>
          </Group>
        </Group>
      </Group>
    </Group>
  );
}

/** Savings goals as gold bars on a shelf inside the safe: each mould fills with gold as its goal fills, and light runs across the bars. */
export function GoldShelf({ bars, width, wall }: { bars: { key: string; pct: number }[]; width: number; wall: string }) {
  const clock = useSharedValue(0);
  useEffect(() => {
    clock.value = withRepeat(withTiming(1, { duration: 5200, easing: Easing.linear, reduceMotion: RM }), -1);
    return () => cancelAnimation(clock);
  }, [clock]);
  const cols = Math.min(4, Math.max(1, bars.length));
  const rows = Math.ceil(bars.length / cols);
  const pad = 16;
  const gap = 10;
  const bw = (width - pad * 2 - gap * (cols - 1)) / cols;
  const bh = Math.min(46, bw * 0.5);
  const rowH = bh + 18;
  const height = pad * 2 + rows * rowH - 6;
  const back = hex(wall, '#1E3328');
  if (width <= 0 || !bars.length) return null;
  return (
    <Canvas pointerEvents="none" style={{ width, height }}>
      <RoundedRect x={0} y={0} width={width} height={height} r={20}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[mix(back, '#000000', 0.45), mix(back, '#000000', 0.2)]} />
      </RoundedRect>
      <RoundedRect x={0} y={0} width={width} height={height} r={20}>
        <RadialGradient c={vec(width / 2, 0)} r={width * 0.7} colors={['rgba(255,214,102,0.2)', 'rgba(255,214,102,0)']} />
      </RoundedRect>
      {Array.from({ length: rows }, (_, r) => (
        <Rect key={r} x={8} y={pad + r * rowH + bh + 2} width={width - 16} height={3} color="rgba(255,255,255,0.1)" />
      ))}
      {bars.map((b, i) => (
        <Ingot key={b.key} x={pad + (i % cols) * (bw + gap)} y={pad + Math.floor(i / cols) * rowH} w={bw} h={bh} pct={b.pct} order={i} clock={clock} />
      ))}
      <RoundedRect x={0.5} y={0.5} width={width - 1} height={height - 1} r={20} style="stroke" strokeWidth={1} color="rgba(255,255,255,0.12)" />
    </Canvas>
  );
}
