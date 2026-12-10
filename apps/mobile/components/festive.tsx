import { View } from 'react-native';
import { Text } from './text';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ART_H, ART_W, type Scene, type Shape } from '../lib/festive-art';

/** Web and tests: the festival banner, standing still. festive.native.tsx draws the moving one. */
const draw = (s: Shape, i: number) =>
  s.stroke ? (
    <Path key={i} d={s.d} fill="none" stroke={s.stroke} strokeWidth={s.width ?? 1} strokeLinecap="round" {...(s.opacity !== undefined ? { opacity: s.opacity } : {})} />
  ) : (
    <Path key={i} d={s.d} fill={s.fill ?? '#000000'} {...(s.opacity !== undefined ? { opacity: s.opacity } : {})} />
  );

export function FestiveBanner({ scene, width, testID }: { scene: Scene; width: number; active?: boolean; testID?: string }) {
  const height = (ART_H * width) / ART_W;
  return (
    <View testID={testID} style={{ width, borderRadius: 18, overflow: 'hidden' }}>
      <Svg width={width} height={height} viewBox={`0 0 ${ART_W} ${ART_H}`}>
        <Defs>
          <LinearGradient id={`sky-${scene.id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={scene.sky[0]} />
            <Stop offset="1" stopColor={scene.sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect width={ART_W} height={ART_H} fill={`url(#sky-${scene.id})`} />
        {[...scene.shapes, ...scene.blinkA, ...scene.blinkB].map(draw)}
      </Svg>
      <View style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: scene.sky[1] }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: scene.ink }}>{scene.title}</Text>
        <Text style={{ fontSize: 12, color: scene.ink, opacity: 0.88 }}>{scene.sub}</Text>
      </View>
    </View>
  );
}
