import { Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../components/text';
import { BrandMark, Icon, NavLink, SheetScreen } from '../components/ui';
import { APP_ICONS, APP_ICON_KEY, DEFAULT_APP_ICON, appIcon } from '../lib/app-icon';
import { useAppState } from '../lib/app-state';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

/** Pick the safe Tijori shows: on the phone's home screen and inside the app. */
export default function AppIconChooser() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const [saved, setSaved] = usePersisted<string>(settings, APP_ICON_KEY, DEFAULT_APP_ICON);
  const chosen = appIcon(saved);
  const note =
    Platform.OS === 'android'
      ? 'Your home screen shows the new icon after you leave Tijori. Some launchers take a few seconds, and a shortcut you placed by hand may need placing again.'
      : 'Inside Tijori the mark changes now. On this device the home screen icon stays as it is.';
  return (
    <SheetScreen testID="appIcon.screen" title="App icon" left={<NavLink label="Done" onPress={() => router.back()} testID="appIcon.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>One safe, six metals. Tijori wears it outside on your home screen and inside as its mark.</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingVertical: 12 }}>
        {APP_ICONS.map((i) => {
          const on = chosen === i.id;
          return (
            <Pressable
              key={i.id}
              testID={`appIcon.${i.id}`}
              onPress={() => setSaved(i.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${i.name}. ${i.line}`}
              style={{ width: 150, alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 20, borderWidth: 2, borderColor: on ? p.accent : 'transparent', backgroundColor: p.card }}
            >
              <BrandMark size={96} icon={i.id} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {on ? <Icon name="check" size={15} color={p.accent} /> : null}
                <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>{i.name}</Text>
              </View>
              <Text style={{ fontSize: 12, lineHeight: 16, color: p.sub, textAlign: 'center', paddingHorizontal: 8 }}>{i.line}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text testID="appIcon.note" style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
        {note}
      </Text>
    </SheetScreen>
  );
}
