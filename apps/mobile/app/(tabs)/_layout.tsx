import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { Slot, useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { useTheme, type IconName } from '../../lib/theme';

type TabKey = 'home' | 'activity' | 'budgets' | 'wealth' | 'insights' | 'settings';

const TABS: { key: TabKey; label: string; href: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'activity', label: 'Activity', href: '/activity', icon: 'activity' },
  { key: 'budgets', label: 'Budgets', href: '/budgets', icon: 'budget' },
  { key: 'wealth', label: 'Wealth', href: '/wealth', icon: 'wealth' },
  { key: 'insights', label: 'Insights', href: '/insights', icon: 'insights' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings' },
];

/** The design's translucent tab bar: 26pt stroke icons over 10pt labels, accent when active.
 *  Six tabs don't fit a phone, so the bar scrolls sideways; the last tab peeks in as the cue.
 *  Hand-rolled (not expo-router's Tabs) to keep the tab.<key> testIDs the e2e suite expects. */
export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const active = TABS.find((t) => t.href === pathname)?.key ?? 'home';
  const { width } = useWindowDimensions();
  const bar = useRef<ScrollViewInstance>(null);
  // 5.6 tabs per screen width: the sixth icon shows half-cut at the edge, which says "scroll".
  const TAB_W = Math.max(64, Math.min(90, Math.floor(width / 5.6)));
  const fits = TAB_W * TABS.length <= width;
  useEffect(() => {
    // keep the active tab in view when it is reached from a link rather than the bar
    const i = TABS.findIndex((t) => t.key === active);
    bar.current?.scrollTo({ x: Math.max(0, i * TAB_W - (width - TAB_W) / 2), animated: true });
  }, [active, width]);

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
        }}
      >
        <ScrollView
          ref={bar}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={!fits}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-around', paddingHorizontal: fits ? 0 : 4 }}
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
              style={{ alignItems: 'center', gap: 2, width: TAB_W, minHeight: 44 }}
            >
              <Icon name={t.icon} size={26} color={color} width={1.8} />
              <Text style={{ fontSize: 10, fontWeight: '500', color }}>{t.label}</Text>
            </Pressable>
          );
        })}
        </ScrollView>
      </View>
    </View>
  );
}
