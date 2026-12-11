import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/text';
import { TourArt } from '../components/tour-art';
import { Icon, PrimaryButton } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { tapHaptic } from '../lib/haptic';
import { writeJson } from '../lib/persisted';
import { tone, useTheme } from '../lib/theme';
import { TOUR, TOUR_SEEN_KEY } from '../lib/tour';

const NATIVE = Platform.OS !== 'web';

/** The tour: ten cards, one idea each, with a small mock of the real screen. Shown once after setup, and again from Settings or the guide. */
export default function Tour() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { settings } = useAppState();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [index, setIndex] = useState(0);
  const pager = useRef<{ scrollTo(o: { x: number; animated: boolean }): void } | null>(null);
  const x = useRef(new Animated.Value(0)).current;
  const last = index === TOUR.length - 1;
  const small = height < 700;
  const artBox = small ? 220 : 280;

  const leave = (to?: 'guide') => {
    writeJson(settings, TOUR_SEEN_KEY, true);
    if (to === 'guide') router.replace('/guide');
    else if (from === 'setup' || !router.canGoBack()) router.replace('/(tabs)');
    else router.back();
  };
  const go = (i: number) => {
    tapHaptic();
    pager.current?.scrollTo({ x: i * width, animated: true });
    // the web build has no momentum end event on a scripted scroll
    if (!NATIVE) setIndex(i);
  };
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.max(0, Math.min(TOUR.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))));

  return (
    <View testID="tour.screen" style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 14 }}>
      <View style={{ height: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub }}>
          {index + 1} of {TOUR.length}
        </Text>
        {last ? null : (
          <Pressable testID="tour.skip" onPress={() => leave()} hitSlop={12} accessibilityRole="button">
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.accent }}>Skip</Text>
          </Pressable>
        )}
      </View>

      <Animated.ScrollView
        ref={pager as never}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: NATIVE, listener: NATIVE ? undefined : (settle as never) })}
        onMomentumScrollEnd={settle}
        style={{ flex: 1 }}
      >
        {TOUR.map((s, i) => {
          const range = [(i - 1) * width, i * width, (i + 1) * width];
          const art = {
            opacity: x.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }),
            transform: [{ translateX: x.interpolate({ inputRange: range, outputRange: [width * 0.3, 0, -width * 0.3] }) }, { scale: x.interpolate({ inputRange: range, outputRange: [0.86, 1, 0.86], extrapolate: 'clamp' }) }],
          };
          const words = { opacity: x.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }) };
          return (
            <View key={s.id} testID={`tour.slide.${s.id}`} style={{ width, paddingHorizontal: 24, justifyContent: 'center', gap: small ? 14 : 22 }}>
              <Animated.View style={[{ height: artBox, alignItems: 'center', justifyContent: 'center' }, art]}>
                <View style={{ position: 'absolute', width: artBox * 0.95, height: artBox * 0.95, borderRadius: artBox, backgroundColor: p.accent, opacity: p.dark ? 0.1 : 0.07 }} />
                <TourArt id={s.id} width={width - 80} />
              </Animated.View>
              <Animated.View style={[{ gap: 6 }, words]}>
                <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: p.accent }}>{s.eyebrow}</Text>
                <Text style={{ fontSize: small ? 25 : 28, lineHeight: small ? 30 : 34, fontWeight: '800', letterSpacing: -0.5, color: p.text }}>{s.title}</Text>
                <Text style={{ fontSize: 15, lineHeight: 21, color: p.sub }}>{s.body}</Text>
              </Animated.View>
              <View style={{ gap: 10 }}>
                {s.points.map((pt, k) => {
                  const t = tone(p, pt.tone);
                  // each line trails the one above it a little as the card slides in
                  const drift = x.interpolate({ inputRange: range, outputRange: [width * (0.18 + k * 0.14), 0, -width * (0.18 + k * 0.14)] });
                  return (
                    <Animated.View key={pt.text} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, words, { transform: [{ translateX: drift }] }]}>
                      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name={pt.icon} size={18} color={t.fg} />
                      </View>
                      <Text style={{ flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500', color: p.text }}>{pt.text}</Text>
                    </Animated.View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </Animated.ScrollView>

      <View style={{ paddingHorizontal: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessibilityLabel={`Card ${index + 1} of ${TOUR.length}`}>
          {TOUR.map((s, i) => (
            <Pressable key={s.id} onPress={() => go(i)} hitSlop={6}>
              <View style={{ width: i === index ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i <= index ? p.accent : p.chev }} />
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {index > 0 ? (
            <View style={{ width: 96 }}>
              <PrimaryButton testID="tour.back" tone="plain" label="Back" onPress={() => go(index - 1)} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>{last ? <PrimaryButton testID="tour.done" label="Start using Tijori" onPress={() => leave()} /> : <PrimaryButton testID="tour.next" label="Next" onPress={() => go(index + 1)} />}</View>
        </View>
        <Pressable testID="tour.guide" onPress={() => leave('guide')} hitSlop={8} style={{ alignSelf: 'center', height: 24, justifyContent: 'center', opacity: last ? 1 : 0 }} disabled={!last}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: p.link }}>Open the full guide</Text>
        </Pressable>
      </View>
    </View>
  );
}
