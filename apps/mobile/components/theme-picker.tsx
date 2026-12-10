import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { THEMES, useTheme, type ThemeInfo } from '../lib/theme';
import { Icon } from './ui';
import { PressScale } from './motion';

/** One tile: a small hero card in the theme's own colours, its name, and a tick when chosen. */
function Swatch({ t, on, onPick }: { t: ThemeInfo; on: boolean; onPick: () => void }) {
  const { p } = useTheme();
  const look = p.dark && t.dark ? t.dark : t.light;
  const grad: [string, string, string] = t.id === 'basic' ? [look.card, look.card, look.card] : look.hero;
  return (
    <PressScale
      testID={`settings.theme.${t.id}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${t.name} theme`}
      onPress={onPick}
      scaleTo={0.95}
      style={{ flexBasis: '47%', flexGrow: 1, borderRadius: 18, padding: 8, backgroundColor: look.bg, borderWidth: 2, borderColor: on ? p.accent : p.line }}
    >
      <View style={{ height: 58, borderRadius: 12, overflow: 'hidden', borderWidth: t.id === 'basic' ? 0.5 : 0, borderColor: look.line }}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 58">
          <Defs>
            <LinearGradient id={`sw-${t.id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={grad[0]} />
              <Stop offset="0.55" stopColor={grad[1]} />
              <Stop offset="1" stopColor={grad[2]} />
            </LinearGradient>
          </Defs>
          <Rect width={100} height={58} fill={`url(#sw-${t.id})`} />
        </Svg>
        <View style={{ position: 'absolute', left: 10, bottom: 8, gap: 4 }}>
          <View style={{ width: 44, height: 6, borderRadius: 3, backgroundColor: t.id === 'basic' ? look.text : 'rgba(255,255,255,0.9)' }} />
          <View style={{ width: 28, height: 4, borderRadius: 2, backgroundColor: t.id === 'basic' ? look.sub : 'rgba(255,255,255,0.6)' }} />
        </View>
        <View style={{ position: 'absolute', right: 8, top: 8, width: 14, height: 14, borderRadius: 7, backgroundColor: look.accent }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: look.text }}>
            {t.name}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: look.sub }}>
            {t.dark ? t.hint : `${t.hint} · always dark`}
          </Text>
        </View>
        {on ? (
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={13} color={p.onAccent} width={3} />
          </View>
        ) : null}
      </View>
    </PressScale>
  );
}

/** All themes in two groups. Picking one restyles every screen at once and is remembered. */
export function useThemePicker() {
  const { design, setDesign } = useTheme();
  const group = (festive: boolean) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {THEMES.filter((t) => t.festive === festive).map((t) => (
        <Swatch key={t.id} t={t} on={design === t.id} onPick={() => setDesign(t.id)} />
      ))}
    </View>
  );
  return { everyday: group(false), festive: group(true) };
}
