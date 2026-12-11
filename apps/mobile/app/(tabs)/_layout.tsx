import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, PanResponder, Pressable, ScrollView, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { Text } from '../../components/text';
import { isSideways, swipeGuard, swipeTarget } from '../../lib/swipe';
import { Slot, useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { NetWorthSnapshot } from './wealth';
import { BillMatcher } from '../../lib/bill-matcher';
import { useAppState } from '../../lib/app-state';
import { usePersisted } from '../../lib/persisted';
import { useTheme, type IconName } from '../../lib/theme';
import { tapHaptic } from '../../lib/haptic';

type TabKey = 'home' | 'activity' | 'flow' | 'budgets' | 'invest' | 'wealth' | 'byaaz' | 'insights' | 'docs' | 'settings';

const TABS: { key: TabKey; label: string; href: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'activity', label: 'Activity', href: '/activity', icon: 'activity' },
  { key: 'flow', label: 'Cash flow', href: '/flow', icon: 'transfer' },
  { key: 'budgets', label: 'Budgets', href: '/budgets', icon: 'budget' },
  { key: 'invest', label: 'Invest', href: '/invest', icon: 'income' },
  { key: 'wealth', label: 'Net worth', href: '/wealth', icon: 'wealth' },
  { key: 'byaaz', label: 'Byaaz', href: '/byaaz', icon: 'givetake' },
  { key: 'insights', label: 'Insights', href: '/insights', icon: 'insights' },
  { key: 'docs', label: 'Docs', href: '/docs', icon: 'doc' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings' },
];

/** A floating pill tab bar that hovers over the content. The active tab sits in its own rounded
 *  highlight. Ten tabs don't fit a phone, so the pill scrolls sideways; the next tab peeks in.
 *  Hand-rolled (not expo-router's Tabs) to keep the tab.<key> testIDs the e2e suite expects. */
export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const active = TABS.find((t) => t.href === pathname)?.key ?? 'home';
  const { settings } = useAppState();
  const [simple] = usePersisted<boolean>(settings, 'simpleMode', false);
  useEffect(() => {
    // Simple mode shows its own one-screen app instead of the tabs.
    if (simple) router.replace('/simple');
  }, [simple, router]);
  const { width } = useWindowDimensions();
  const bar = useRef<ScrollViewInstance>(null);
  // The pill is the screen less 16pt each side. 4.6 tabs fit in it: the fifth shows half, which says "scroll".
  const PILL_W = Math.min(width - 32, 520);
  const TAB_W = Math.max(68, Math.min(96, Math.floor((PILL_W - 12) / 4.6)));
  const fits = TAB_W * TABS.length <= PILL_W - 12;
  // Where each tab sits in the dock, so the highlight knows where to slide.
  const [tabPos, setTabPos] = useState<{ x: Partial<Record<TabKey, number>>; y: number }>({ x: {}, y: 6 });
  const tabX = tabPos.x;
  const tabY = tabPos.y;
  useEffect(() => {
    // keep the active tab in view when it is reached from a link rather than the bar
    const i = TABS.findIndex((t) => t.key === active);
    bar.current?.scrollTo({ x: Math.max(0, i * TAB_W - (PILL_W - TAB_W) / 2), animated: true });
  }, [active, PILL_W, TAB_W]);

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
    const slide = (to: number, duration: number, done?: () => void) => Animated.timing(shift, { toValue: to, duration, easing: ease, useNativeDriver: true }).start(({ finished }) => finished && done?.());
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
        <BillMatcher />
      </Animated.View>
      <View
        testID="tab"
        accessibilityRole="tablist"
        style={{
          position: 'absolute',
          alignSelf: 'center',
          width: PILL_W,
          bottom: Math.max(insets.bottom, 10) + 6,
          height: 66,
          borderRadius: 33,
          backgroundColor: p.bar,
          borderWidth: 0.5,
          borderColor: p.line,
          overflow: 'hidden',
          shadowColor: '#000',
          shadowOpacity: p.modern ? 0.08 : 0.18,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 12,
        }}
      >
        <ScrollView ref={bar} horizontal showsHorizontalScrollIndicator={false} scrollEnabled={!fits} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: fits ? 'space-around' : 'flex-start', paddingHorizontal: 6 }}>
          <TabHighlight x={tabX[active]} y={tabY} width={TAB_W} color={p.modern ? p.text : p.fill} />
          {TABS.map((t) => {
            const on = t.key === active;
            const color = on ? (p.modern ? p.bg : p.text) : p.sub;
            return (
              <Pressable
                key={t.key}
                testID={`tab.${t.key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (!on) tapHaptic();
                  router.replace(t.href as never);
                }}
                onLayout={(e) => {
                  const { x, y } = e.nativeEvent.layout;
                  if (tabX[t.key] !== x || tabY !== y) setTabPos((cur) => ({ x: { ...cur.x, [t.key]: x }, y }));
                }}
                style={{ zIndex: 1, width: TAB_W, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', gap: 2 }}
              >
                <TabPop on={on}>
                  <Icon name={t.icon} size={24} color={on && !p.modern ? p.accent : color} width={on ? 2.1 : 1.8} />
                </TabPop>
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: on ? '700' : '500', color }}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

/** The active tab's pill. It slides from tab to tab instead of jumping, and lands with a soft spring. */
function TabHighlight({ x, y, width, color }: { x: number | undefined; y: number; width: number; color: string }) {
  const pos = useRef<Animated.Value | null>(null);
  if (pos.current === null && x !== undefined) pos.current = new Animated.Value(x);
  useEffect(() => {
    if (x === undefined || !pos.current) return;
    Animated.spring(pos.current, { toValue: x, useNativeDriver: true, speed: 22, bounciness: 5 }).start();
  }, [x]);
  if (x === undefined || !pos.current) return null;
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', zIndex: 0, left: 0, top: y, width, height: 54, borderRadius: 27, backgroundColor: color, transform: [{ translateX: pos.current }] }} />;
}

/** The icon of the tab just chosen dips and springs back, so the choice is felt as well as seen. */
function TabPop({ on, children }: { on: boolean; children: ReactNode }) {
  const s = useRef(new Animated.Value(1)).current;
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current) {
      s.setValue(0.72);
      Animated.spring(s, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 14 }).start();
    }
    was.current = on;
  }, [on, s]);
  return <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>;
}
