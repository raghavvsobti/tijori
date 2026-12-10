import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { Text } from './text';
import { Canvas, Circle, Group, LinearGradient, Path, Rect, vec, Skia } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { ART_H, ART_W, burstRays, pieces, type Burst, type Scene, type Shape } from '../lib/festive-art';

/** The festival banner, moving: lights blink, snow and confetti fall, fireworks bloom. One clock per kind of motion. */

const loop = (ms: number, reverse = false) => withRepeat(withTiming(1, { duration: ms, easing: reverse ? Easing.inOut(Easing.sin) : Easing.linear, reduceMotion: ReduceMotion.System }), -1, reverse);

function Draw({ s }: { s: Shape }) {
  const path = useMemo(() => Skia.Path.MakeFromSVGString(s.d), [s.d]);
  if (!path) return null;
  if (s.stroke) return <Path path={path} style="stroke" strokeWidth={s.width ?? 1} strokeCap="round" strokeJoin="round" color={s.stroke} {...(s.opacity !== undefined ? { opacity: s.opacity } : {})} />;
  return <Path path={path} color={s.fill ?? '#000000'} {...(s.opacity !== undefined ? { opacity: s.opacity } : {})} />;
}

function BurstView({ b, clock, offset }: { b: Burst; clock: SharedValue<number>; offset: number }) {
  const rays = useMemo(() => burstRays(b), [b]);
  const transform = useDerivedValue(() => {
    const ph = (clock.value + offset) % 1;
    return [{ scale: 0.2 + 0.95 * ph }];
  });
  const opacity = useDerivedValue(() => {
    const ph = (clock.value + offset) % 1;
    return ph < 0.3 ? ph / 0.3 : 1 - (ph - 0.3) / 0.7;
  });
  return (
    <Group origin={vec(b.x, b.y)} transform={transform} opacity={opacity}>
      <Path path={rays} style="stroke" strokeWidth={2} strokeCap="round" color={b.color} />
    </Group>
  );
}

const SNOW = pieces(30, 7);
const CONFETTI = pieces(26, 31);

export function FestiveBanner({ scene, width, active = true, testID }: { scene: Scene; width: number; active?: boolean; testID?: string }) {
  const k = width / ART_W;
  const height = ART_H * k;
  const fall = useSharedValue(0);
  const blink = useSharedValue(0);
  const boom = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(fall);
      cancelAnimation(blink);
      cancelAnimation(boom);
      return;
    }
    fall.value = loop(9000);
    blink.value = loop(800, true);
    boom.value = loop(2100);
    return () => {
      cancelAnimation(fall);
      cancelAnimation(blink);
      cancelAnimation(boom);
    };
  }, [active, fall, blink, boom]);
  const snowFall = useDerivedValue(() => [{ translateY: fall.value * ART_H }]);
  const confFall = useDerivedValue(() => [{ translateY: ((fall.value * 1.5) % 1) * ART_H }, { translateX: Math.sin(fall.value * Math.PI * 6) * 4 }]);
  const a = useDerivedValue(() => 0.25 + 0.75 * blink.value);
  const b = useDerivedValue(() => 1 - 0.75 * blink.value);
  const flakes = (dy: number) => (scene.snow ? SNOW.slice(0, scene.snow).map((f, i) => <Circle key={i} cx={f.x} cy={f.y + dy} r={1.4 + f.s * 2.4} color={`rgba(255,255,255,${(0.45 + f.s * 0.45).toFixed(2)})`} />) : null);
  const bits = (dy: number) =>
    scene.confetti
      ? CONFETTI.map((f, i) => (
          <Group key={i} origin={vec(f.x, f.y + dy)} transform={[{ rotate: f.s * Math.PI }]}>
            <Rect x={f.x} y={f.y + dy} width={3} height={6} color={scene.confetti![i % scene.confetti!.length]!} />
          </Group>
        ))
      : null;
  return (
    <View testID={testID} style={{ width, borderRadius: 18, overflow: 'hidden' }}>
      <Canvas style={{ width, height }}>
        <Group transform={[{ scale: k }]}>
          <Rect x={0} y={0} width={ART_W} height={ART_H}>
            <LinearGradient start={vec(0, 0)} end={vec(0, ART_H)} colors={scene.sky} />
          </Rect>
          {(scene.bursts ?? []).map((x, i) => (
            <BurstView key={i} b={x} clock={boom} offset={i / 3} />
          ))}
          {scene.shapes.map((s, i) => (
            <Draw key={i} s={s} />
          ))}
          <Group opacity={a}>
            {scene.blinkA.map((s, i) => (
              <Draw key={i} s={s} />
            ))}
          </Group>
          <Group opacity={b}>
            {scene.blinkB.map((s, i) => (
              <Draw key={i} s={s} />
            ))}
          </Group>
          {scene.snow ? (
            <Group transform={snowFall}>
              {flakes(0)}
              {flakes(-ART_H)}
            </Group>
          ) : null}
          {scene.confetti ? (
            <Group transform={confFall}>
              {bits(0)}
              {bits(-ART_H)}
            </Group>
          ) : null}
        </Group>
      </Canvas>
      <View style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: scene.sky[1] }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: scene.ink }}>{scene.title}</Text>
        <Text style={{ fontSize: 12, color: scene.ink, opacity: 0.88 }}>{scene.sub}</Text>
      </View>
    </View>
  );
}
