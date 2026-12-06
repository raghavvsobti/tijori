import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, ScrollView, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { isSideways, swipeGuard, swipeTarget } from '../../lib/swipe';
import { Slot, useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { NetWorthSnapshot } from './wealth';
import { useTheme, type IconName } from '../../lib/theme';

type TabKey = 'home' | 'activity' | 'budgets' | 'invest' | 'wealth' | 'insights' | 'settings';

const TABS: { key: TabKey; label: string; href: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'activity', label: 'Activity', href: '/activity', icon: 'activity' },
  { key: 'budgets', label: 'Budgets', href: '/budgets', icon: 'budget' },
  { key: 'invest', label: 'Invest', href: '/invest', icon: 'income' },
  { key: 'wealth', label: 'Net worth', href: '/wealth', icon: 'wealth' },
  { key: 'insights', label: 'Insights', href: '/insights', icon: 'insights' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings' },
];

/** The design's translucent tab bar: 26pt stroke icons over 10pt labels, accent when active.
 *  Seven tabs don't fit a phone, so the bar scrolls sideways; the last tab peeks in as the cue.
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

  // Swipe left or right anywhere on a tab to move to the next or previous one. Horizontal
  // scrollers inside a tab (Home's currency cards) claim their own drags first, so they keep working.
  const index = TABS.findIndex((t) => t.key === active);
  const indexRef = useRef(index);
  indexRef.current = index;
  const shift = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(width);
  widthRef.current = width;
  const pan = useMemo(() => {
    // iOS's standard ease (no overshoot, no bounce).
    const ease = Easing.bezier(0.25, 0.1, 0.25, 1);
    const slide = (to: number, duration: number, done?: () => void) =>
      Animated.timing(shift, { toValue: to, duration, easing: ease, useNativeDriver: true }).start(({ finished }) => finished && done?.());
    return PanResponder.create({
      // Capture phase: tappable rows would otherwise keep the touch and swallow the swipe.
      onMoveShouldSetPanResponderCapture: (_, g) => !swipeGuard.inside && isSideways(g.dx, g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const i = indexRef.current;
        const blocked = (g.dx > 0 && i === 0) || (g.dx < 0 && i === TABS.length - 1);
        // The page follows the finger 1:1; past the first or last tab it only gives a little.
        shift.setValue(blocked ? g.dx * 0.12 : g.dx);
      },
      onPanResponderRelease: (_, g) => {
        const w = widthRef.current;
        const next = swipeTarget(indexRef.current, TABS.length, g.dx, g.vx);
        if (next === indexRef.current) return slide(0, 220);
        const out = g.dx < 0 ? -w : w;
        // Finish sliding this tab off, then bring the next one in from the opposite edge.
        slide(out, Math.max(120, Math.round(200 * (1 - Math.abs(g.dx) / w))), () => {
          shift.setValue(-out);
          router.replace(TABS[next]!.href as never);
          requestAnimationFrame(() => slide(0, 280));
        });
      },
      onPanResponderTerminate: () => slide(0, 220),
    });
  }, [router, shift]);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Animated.View style={{ flex: 1, overflow: 'hidden', transform: [{ translateX: shift }] }} {...pan.panHandlers}>
        <Slot />
        <NetWorthSnapshot />
      </Animated.View>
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
