import { useState, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../lib/theme';
import { HeroGlow } from './glow';
import { PressScale } from './motion';

/** The big card on Home. Basic: a plain card. Modern: a living gradient (Skia on the phone) that springs under the finger. */
export function HeroSurface({ width, children, style, testID, onPress, active = true }: { width: number; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; onPress: () => void; active?: boolean }) {
  const { p } = useTheme();
  const [height, setHeight] = useState(0);
  if (!p.modern) {
    return (
      <Pressable testID={testID} onPress={onPress} style={[{ width, backgroundColor: p.card, borderRadius: 20 }, style]}>
        {children}
      </Pressable>
    );
  }
  return (
    <PressScale
      testID={testID}
      onPress={onPress}
      scaleTo={0.98}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={[{ width, borderRadius: 26, shadowColor: p.hero[1], shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 }, style]}
    >
      <HeroGlow width={width} height={height} colors={p.hero} radius={26} active={active} decor={p.decor} />
      {children}
    </PressScale>
  );
}

/** Text colours on the hero card: white on Modern's gradient, the usual ones on Basic. */
export function heroInk(p: ReturnType<typeof useTheme>['p']) {
  return p.modern
    ? { text: '#FFFFFF', sub: 'rgba(255,255,255,0.8)', sub2: 'rgba(255,255,255,0.9)', neg: '#FFD5DC', track: 'rgba(255,255,255,0.25)', bar: '#FFFFFF' }
    : { text: p.text, sub: p.sub, sub2: p.sub2, neg: p.neg, track: p.track, bar: '' };
}
