import { useState, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { mix, useTheme } from '../lib/theme';
import { HeroGlow } from './glow';
import { PressScale } from './motion';

/** The big card on Home. Basic: a plain card. The themed designs: a solid plate with a vault seam that springs under the finger. */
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
    <PressScale testID={testID} onPress={onPress} scaleTo={0.98} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={[{ width, borderRadius: 24 }, style]}>
      <HeroGlow width={width} height={height} colors={p.hero} radius={24} ink={p.onHero} active={active} />
      {children}
    </PressScale>
  );
}

/** Text colours on the hero card: the theme's own on-hero ink in the themed designs, the usual ones on Basic. */
export function heroInk(p: ReturnType<typeof useTheme>['p']) {
  return p.modern
    ? { text: p.onHero, sub: mix(p.onHero, p.hero[0], 0.25), sub2: mix(p.onHero, p.hero[0], 0.1), neg: mix(p.onHero, p.neg, 0.55), track: mix(p.hero[0], p.onHero, 0.22), bar: p.heroBar }
    : { text: p.text, sub: p.sub, sub2: p.sub2, neg: p.neg, track: p.track, bar: '' };
}
