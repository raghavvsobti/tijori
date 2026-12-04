import { Pressable, Text, View } from 'react-native';
import { Slot, useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { useTheme, type IconName } from '../../lib/theme';

type TabKey = 'home' | 'activity' | 'wealth' | 'insights' | 'settings';

const TABS: { key: TabKey; label: string; href: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'activity', label: 'Activity', href: '/activity', icon: 'activity' },
  { key: 'wealth', label: 'Wealth', href: '/wealth', icon: 'wealth' },
  { key: 'insights', label: 'Insights', href: '/insights', icon: 'insights' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings' },
];

/** The design's translucent tab bar: 26pt stroke icons over 10pt labels, accent when active.
 *  Hand-rolled (not expo-router's Tabs) to keep the tab.<key> testIDs the e2e suite expects. */
export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const active = TABS.find((t) => t.href === pathname)?.key ?? 'home';

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flex: 1 }}>
        <Slot />
      </View>
      <View
        testID="tab"
        accessibilityRole="tablist"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
          backgroundColor: p.bar,
          borderTopWidth: 0.5,
          borderTopColor: p.line,
          flexDirection: 'row',
          justifyContent: 'space-around',
        }}
      >
        {TABS.map((t) => {
          const color = t.key === active ? p.accent : p.sub;
          return (
            <Pressable
              key={t.key}
              testID={`tab.${t.key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: t.key === active }}
              onPress={() => router.replace(t.href as never)}
              style={{ alignItems: 'center', gap: 2, width: 74, minHeight: 44 }}
            >
              <Icon name={t.icon} size={26} color={color} width={1.8} />
              <Text style={{ fontSize: 10, fontWeight: '500', color }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
