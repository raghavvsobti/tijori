import { View } from 'react-native';
import { Slot, useRouter, usePathname } from 'expo-router';
import { TabBar, colors } from '@tijori/ui';

type TabKey = 'home' | 'activity' | 'wealth' | 'insights' | 'settings';

const TABS: { key: TabKey; label: string; href: string }[] = [
  { key: 'home', label: 'Home', href: '/' },
  { key: 'activity', label: 'Activity', href: '/activity' },
  { key: 'wealth', label: 'Wealth', href: '/wealth' },
  { key: 'insights', label: 'Insights', href: '/insights' },
  { key: 'settings', label: 'Settings', href: '/settings' },
];

/** A hand-rolled tab shell (not expo-router's own Tabs) so the bar uses `@tijori/ui`'s TabBar and
 *  keeps the dot-separated testIDs (tab.activity, tab.wealth, …) the e2e suite expects. */
export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const active = TABS.find((t) => t.href === pathname)?.key ?? 'home';

  return (
    <View style={{ flex: 1, backgroundColor: colors.light.background }}>
      <View style={{ flex: 1 }}>
        <Slot />
      </View>
      <TabBar
        testID="tab"
        tabs={TABS.map(({ key, label }) => ({ key, label }))}
        activeKey={active}
        onSelect={(key) => router.replace(TABS.find((t) => t.key === key)!.href as never)}
      />
    </View>
  );
}
