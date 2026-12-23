import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tapHaptic } from '../../lib/haptic';
import { useConfig } from '../../lib/khazanchi/use-config';
import { KhazanchiLogo, useCalm } from './logo';

const SIZE = 58;
const NATIVE = Platform.OS !== 'web';

/**
 * The floating Khazanchi button on the main pages. It sticks to the right edge, above the dock.
 * Drag it up or down to move it out of the way. It stays where you leave it.
 * `clearBottom` is the room the dock takes at the bottom.
 */
export function KhazanchiButton({ clearBottom }: { clearBottom: number }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [config, change] = useConfig();
  const [height, setHeight] = useState(0);
  const top = insets.top + 76;
  const bottom = Math.max(top, height - clearBottom - SIZE - 14);
  const rest = top + (bottom - top) * Math.min(1, Math.max(0, config.buttonY));
  const drag = useRef(new Animated.Value(0)).current;
  const live = useRef({ rest, top, bottom, change });
  live.current = { rest, top, bottom, change };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_e, g) => {
          const { rest: r, top: t, bottom: b } = live.current;
          drag.setValue(Math.min(b, Math.max(t, r + g.dy)) - r);
        },
        onPanResponderRelease: (_e, g) => {
          const { rest: r, top: t, bottom: b, change: save } = live.current;
          const y = Math.min(b, Math.max(t, r + g.dy));
          drag.setValue(0);
          save({ buttonY: b > t ? (y - t) / (b - t) : 1 });
        },
        onPanResponderTerminate: () => drag.setValue(0),
      }),
    [drag],
  );
  const calm = useCalm();
  const float = useRef(new Animated.Value(0)).current;
  const halo = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    float.setValue(0);
    halo.setValue(0);
    if (calm || !config.button) return;
    const glide = (toValue: number) => Animated.timing(float, { toValue, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE });
    const bob = Animated.loop(Animated.sequence([glide(1), glide(0)]));
    const ring = Animated.loop(Animated.timing(halo, { toValue: 1, duration: 2800, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }));
    bob.start();
    ring.start();
    return () => {
      bob.stop();
      ring.stop();
    };
  }, [calm, config.button, float, halo]);
  const lift = float.interpolate({ inputRange: [0, 1], outputRange: [3, -5] });
  if (!config.button) return null;
  return (
    <View pointerEvents="box-none" onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {height > 0 ? (
        <Animated.View
          {...pan.panHandlers}
          style={{
            position: 'absolute',
            right: 12,
            top: rest,
            width: SIZE + 6,
            height: SIZE + 6,
            borderRadius: (SIZE + 6) / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#E0A526',
            transform: [{ translateY: Animated.add(drag, lift) }],
            ...(Platform.OS === 'web' ? { boxShadow: '0 10px 24px -8px rgba(0,0,0,0.55)' } : { elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } }),
          }}
        >
          {calm ? null : (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: SIZE + 6,
                height: SIZE + 6,
                borderRadius: (SIZE + 6) / 2,
                borderWidth: 2,
                borderColor: '#E0A526',
                opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
              }}
            />
          )}
          <Pressable
            testID="khazanchi.button"
            accessibilityRole="button"
            accessibilityLabel="Ask Khazanchi"
            onPress={() => {
              tapHaptic();
              router.push('/khazanchi' as never);
            }}
            style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
          >
            <KhazanchiLogo id={config.logo} size={SIZE} />
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}
