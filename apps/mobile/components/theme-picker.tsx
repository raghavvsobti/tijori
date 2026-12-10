import { View } from 'react-native';
import { Text } from './text';
import { THEMES, useTheme, type ThemeInfo } from '../lib/theme';
import { Icon } from './ui';
import { PressScale } from './motion';

/** One tile: a small hero card in the theme's own colours, its name, and a tick when chosen. */
function Swatch({ t, on, onPick }: { t: ThemeInfo; on: boolean; onPick: () => void }) {
  const { p } = useTheme();
  const look = p.dark && t.dark ? t.dark : t.light;
  const hero = t.id === 'basic' ? look.card : look.hero[0];
  const onHero = t.id === 'basic' ? look.text : look.onHero;
  return (
    <PressScale
      testID={`settings.theme.${t.id}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${t.name} theme`}
      onPress={onPick}
      scaleTo={0.95}
      style={{ flexBasis: '47%', flexGrow: 1, borderRadius: 18, padding: 8, backgroundColor: look.bg, borderWidth: 2, borderColor: on ? p.text : p.line }}
    >
      <View style={{ height: 58, borderRadius: 12, overflow: 'hidden', backgroundColor: hero, borderWidth: 1, borderColor: look.line }}>
        <View style={{ position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderRadius: 9, borderWidth: 1, borderColor: onHero, opacity: 0.16 }} />
        <View style={{ position: 'absolute', left: 10, bottom: 9, gap: 4 }}>
          <View style={{ width: 44, height: 6, borderRadius: 3, backgroundColor: onHero }} />
          <View style={{ width: 28, height: 4, borderRadius: 2, backgroundColor: onHero, opacity: 0.55 }} />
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
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: p.modern ? p.text : p.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={13} color={p.modern ? p.bg : p.onAccent} width={3} />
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
