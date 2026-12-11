import { useState, type ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { mix, useTheme } from '../lib/theme';
import { HAS_FX, HeroFace } from './fx';
import { HeroGlow } from './glow';
import { Card } from './ui';
import { PressScale } from './motion';
import { HAS_WEATHER, WeatherCap } from './weather';
import { useWeather } from '../lib/weather';

/** The big card on Home. Basic: a plain card. The themed designs: a solid plate with a vault seam that springs under the finger. */
export function HeroSurface({ width, children, style, testID, onPress, active = true }: { width: number; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; onPress: () => void; active?: boolean }) {
  const { p, design } = useTheme();
  const [height, setHeight] = useState(0);
  const wintry = HAS_WEATHER && design === 'christmas';
  const weather = useWeather(wintry);
  if (!p.modern) {
    return (
      <Pressable testID={testID} onPress={onPress} style={[{ width, backgroundColor: p.card, borderRadius: 20 }, style]}>
        {children}
      </Pressable>
    );
  }
  return (
    <PressScale testID={testID} onPress={onPress} scaleTo={0.98} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={[{ width, borderRadius: 24 }, style]}>
      {HAS_FX ? (
        <HeroFace width={width} height={height} color={p.hero[0]} radius={24} ink={p.onHero} accent={p.accent} active={active} />
      ) : (
        <HeroGlow width={width} height={height} colors={p.hero} radius={24} ink={p.onHero} active={active} />
      )}
      {children}
      {wintry ? <WeatherCap width={width} height={height} radius={24} mode={weather} active={active} /> : null}
    </PressScale>
  );
}

/** A summary card that wears the hero face: the top card on Budgets, Cash flow, Invest and Net worth. Basic keeps a plain card. */
export function HeroCard({ children, style, testID, active = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; active?: boolean }) {
  const { p, design } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const wintry = HAS_WEATHER && design === 'christmas';
  const weather = useWeather(wintry);
  if (!p.modern) {
    return (
      <Card {...(testID ? { testID } : {})} style={style}>
        {children}
      </Card>
    );
  }
  return (
    <View testID={testID} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={[{ borderRadius: 24 }, style]}>
      {HAS_FX ? <HeroFace width={box.w} height={box.h} color={p.hero[0]} radius={24} ink={p.onHero} accent={p.accent} active={active} /> : <HeroGlow width={box.w} height={box.h} colors={p.hero} radius={24} ink={p.onHero} />}
      {children}
      {wintry ? <WeatherCap width={box.w} height={box.h} radius={24} mode={weather} active={active} /> : null}
    </View>
  );
}

/** Text colours on the hero card: the theme's own on-hero ink in the themed designs, the usual ones on Basic. */
export function heroInk(p: ReturnType<typeof useTheme>['p']) {
  return p.modern
    ? { text: p.onHero, sub: mix(p.onHero, p.hero[0], 0.25), sub2: mix(p.onHero, p.hero[0], 0.1), neg: mix(p.onHero, p.neg, 0.55), track: mix(p.hero[0], p.onHero, 0.22), bar: p.heroBar }
    : { text: p.text, sub: p.sub, sub2: p.sub2, neg: p.neg, track: p.track, bar: '' };
}
