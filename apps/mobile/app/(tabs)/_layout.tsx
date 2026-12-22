import { useCloseOnLock } from '../../lib/use-close-on-lock';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/text';
import { isSideways, swipeGuard, swipeTarget } from '../../lib/swipe';
import { Slot, useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { NetWorthSnapshot } from './wealth';
import { BillMatcher } from '../../lib/bill-matcher';
import { useAppState } from '../../lib/app-state';
import { readJson, usePersisted, writeJson } from '../../lib/persisted';
import { MarketDrawer } from '../../components/market-drawer';
import { KhazanchiButton } from '../../components/khazanchi/fab';
import { WidgetSync } from '../../components/widget-sync';
import { onMarketsRequest } from '../../lib/market-open';
import { DOCK_PAGES, countVisit, dockPages, togglePin, type TabUse } from '../../lib/dock';
import { useTheme, type IconName } from '../../lib/theme';
import { tapHaptic } from '../../lib/haptic';
import { LINKS, TABS, type TabKey } from '../../lib/nav';
import { useWide } from '../../lib/web-frame';

const PAGES = TABS.filter((t) => t.key !== 'home').map((t) => t.key);

/** A floating pill dock that hovers over the content. It holds five things and never scrolls: Home, three pages
 *  (pinned ones first, then the most opened) and More, which opens a sheet with every other page.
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
  // The wide web app has a side menu: no dock, no swipe between pages.
  const wide = useWide();
  const [pins, setPins] = usePersisted<string[]>(settings, 'dockPins', []);
  // Use is read once, when the app opens: the dock must not reshuffle under the thumb in the middle of a visit.
  const [use] = useState<TabUse>(() => readJson<TabUse>(settings, 'tabUse', {}));
  useEffect(() => {
    if (active !== 'home') writeJson(settings, 'tabUse', countVisit(readJson<TabUse>(settings, 'tabUse', {}), active));
  }, [active, settings]);
  const docked = useMemo(() => dockPages(PAGES, pins, use), [pins, use]);
  const dock = useMemo(() => TABS.filter((t) => t.key === 'home' || docked.includes(t.key)), [docked]);
  const [more, setMore] = useState(false);
  const elsewhere = !dock.some((t) => t.key === active);
  const PILL_W = Math.min(width - 32, 520);
  const TAB_W = Math.floor((PILL_W - 12) / (dock.length + 1));
  // Where each tab sits in the dock, so the highlight knows where to slide.
  const [tabPos, setTabPos] = useState<{ x: Partial<Record<TabKey | 'more', number>>; y: number }>({ x: {}, y: 6 });
  const tabX = tabPos.x;
  const tabY = tabPos.y;

  // Swipe left or right anywhere on a tab to move to the next or previous one. Horizontal
  // scrollers inside a tab (Home's currency cards) claim their own drags first, so they keep working.
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null);
  const [drawerSide, setDrawerSide] = useState<'left' | 'right'>('left');
  useEffect(() => {
    if (drawer) setDrawerSide(drawer);
  }, [drawer]);
  // the rates widget opens the drawer
  useEffect(() => onMarketsRequest(() => setDrawer('left')), []);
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
        const i = indexRef.current;
        // Pushed into the wall at either end: the markets drawer comes out of that wall.
        if (((g.dx > 0 && i === 0) || (g.dx < 0 && i === TABS.length - 1)) && (Math.abs(g.dx) > 60 || Math.abs(g.vx) > 0.5)) {
          slide(0, 220);
          tapHaptic();
          return setDrawer(g.dx > 0 ? 'left' : 'right');
        }
        const next = swipeTarget(i, TABS.length, g.dx, g.vx);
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
      <Animated.View style={{ flex: 1, overflow: 'hidden', transform: [{ translateX: shift }] }} {...(wide ? {} : pan.panHandlers)}>
        <Slot />
        <NetWorthSnapshot />
        <BillMatcher />
      </Animated.View>
      <WidgetSync />
      <LockCloses open={drawer !== null} close={() => setDrawer(null)} />
      <MarketDrawer open={drawer !== null} side={drawer ?? drawerSide} onClose={() => setDrawer(null)} />
      <KhazanchiButton clearBottom={wide ? 10 : Math.max(insets.bottom, 10) + 6 + 66} />
      <View
        testID="tab"
        accessibilityRole="tablist"
        style={{
          display: wide ? 'none' : 'flex',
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
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 6 }}>
          <TabHighlight x={tabX[elsewhere || more ? 'more' : active]} y={tabY} width={TAB_W} color={p.modern ? p.text : p.fill} />
          {[...dock, { key: 'more' as const, label: elsewhere ? (TABS.find((t) => t.key === active)?.label ?? 'More') : 'More', href: '', icon: 'more' as IconName }].map((t) => {
            const on = t.key === 'more' ? elsewhere || more : t.key === active && !more;
            const color = on ? (p.modern ? p.bg : p.text) : p.sub;
            return (
              <Pressable
                key={t.key}
                testID={`tab.${t.key}`}
                accessibilityRole="tab"
                accessibilityLabel={t.key === 'more' ? 'More pages' : t.label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (t.key === 'more') {
                    tapHaptic();
                    return setMore(true);
                  }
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
        </View>
      </View>
      <MoreSheet
        open={more}
        onClose={() => setMore(false)}
        pages={TABS.filter((t) => t.key !== 'home')}
        docked={docked}
        pins={pins}
        active={active}
        onPin={(key) => setPins(togglePin(pins, key))}
        onGo={(href) => {
          setMore(false);
          router.replace(href as never);
        }}
        onOpen={(href) => {
          setMore(false);
          router.push(href as never);
        }}
        bottom={Math.max(insets.bottom, 10)}
      />
    </View>
  );
}

/**
 * Every page that is not in the dock, as a sheet over the app. Tap a page to open it. Tap its pin to keep it in the dock.
 * The pages already in the dock sit in a row at the bottom, so a pin can be taken off again.
 */
/** Shuts the markets drawer when the app locks: a drawer is drawn above everything, the lock screen too. */
function LockCloses({ open, close }: { open: boolean; close: () => void }) {
  useCloseOnLock(open, close);
  return null;
}

function MoreSheet({
  open,
  onClose,
  pages,
  docked,
  pins,
  active,
  onPin,
  onGo,
  onOpen,
  bottom,
}: {
  open: boolean;
  onClose: () => void;
  pages: typeof TABS;
  docked: string[];
  pins: string[];
  active: TabKey;
  onPin: (key: string) => void;
  onGo: (href: string) => void;
  /** Opens a page over the current one, for the quick links. */
  onOpen: (href: string) => void;
  bottom: number;
}) {
  const { p } = useTheme();
  useCloseOnLock(open, onClose);
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!open) return;
    rise.setValue(0);
    Animated.spring(rise, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 6 }).start();
  }, [open, rise]);
  const others = pages.filter((t) => !docked.includes(t.key));
  const inDock = pages.filter((t) => docked.includes(t.key));
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable testID="more.close" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: p.scrim, justifyContent: 'flex-end' }}>
        <Animated.View style={{ transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) }] }}>
          <Pressable testID="more.sheet" onPress={() => undefined} style={{ margin: 12, marginBottom: bottom + 6, padding: 16, borderRadius: 28, backgroundColor: p.card, borderWidth: 0.5, borderColor: p.line, gap: 14 }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: p.line }} />
            <Text style={{ fontSize: 20, fontWeight: '800', letterSpacing: -0.3, color: p.text }}>More pages</Text>
            <View style={{ gap: 8 }}>
              {others.map((t, i) => (
                <Animated.View key={t.key} style={{ opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14 + i * 8, 0] }) }] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 18, backgroundColor: t.key === active ? p.fill : 'transparent' }}>
                    <Pressable testID={`tab.${t.key}`} accessibilityRole="button" accessibilityLabel={t.label} onPress={() => onGo(t.href)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 }}>
                      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name={t.icon} size={22} color={p.modern ? p.text : p.accent} width={1.9} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: p.text }}>
                          {t.label}
                        </Text>
                        {t.hint ? (
                          <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                            {t.hint}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    <Pressable
                      testID={`more.pin.${t.key}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Keep ${t.label} in the dock`}
                      onPress={() => onPin(t.key)}
                      hitSlop={6}
                      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Icon name="pin" size={20} color={p.sub} width={1.8} />
                    </Pressable>
                  </View>
                </Animated.View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {LINKS.map((l) => (
                <Pressable
                  key={l.key}
                  testID={`more.link.${l.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={l.label}
                  onPress={() => onOpen(l.href)}
                  style={{ flexGrow: 1, flexBasis: '45%', alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 18, backgroundColor: p.fill }}
                >
                  <Icon name={l.icon} size={22} color={p.modern ? p.text : p.accent} width={1.9} />
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: p.text }}>
                    {l.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={{ height: 0.5, backgroundColor: p.line }} />
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: p.sub }}>In the dock</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {inDock.map((t) => {
                  const pinned = pins.includes(t.key);
                  return (
                    <Pressable
                      key={t.key}
                      testID={`more.dock.${t.key}`}
                      accessibilityRole="button"
                      accessibilityLabel={pinned ? `Unpin ${t.label}` : `Pin ${t.label}`}
                      onPress={() => onPin(t.key)}
                      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: 20, backgroundColor: pinned ? p.text : p.fill }}
                    >
                      <Icon name={pinned ? 'pin' : t.icon} size={16} color={pinned ? p.bg : p.sub} width={1.9} />
                      <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: pinned ? p.bg : p.text, flexShrink: 1 }}>
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>Tap a pin to keep a page in the dock. The dock holds {DOCK_PAGES}. Slots you leave free go to the pages you open most.</Text>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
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
