import { useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '../lib/theme';

/** A plain slider: drag or tap the track. Snaps to `step`. */
export function Slider({ value, min, max, step = 1, onChange, testID }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; testID?: string }) {
  const { p } = useTheme();
  const [width, setWidth] = useState(0);
  const left = useRef(0);
  const state = useRef({ width, min, max, step, onChange });
  state.current = { width, min, max, step, onChange };
  const at = (pageX: number) => {
    const s = state.current;
    if (!s.width) return;
    const t = Math.min(1, Math.max(0, (pageX - left.current) / s.width));
    const v = s.min + Math.round((t * (s.max - s.min)) / s.step) * s.step;
    s.onChange(Number(v.toFixed(6)));
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        // children ignore touches, so locationX is measured from the track's left edge
        left.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
        at(e.nativeEvent.pageX);
      },
      onPanResponderMove: (e) => at(e.nativeEvent.pageX),
    }),
  ).current;
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const t = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <View testID={testID} onLayout={onLayout} {...pan.panHandlers} style={{ height: 36, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: p.fill }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, width: t * width, height: 6, borderRadius: 3, backgroundColor: p.accent }} />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: t * width - 13, width: 26, height: 26, borderRadius: 13, backgroundColor: p.accent, borderWidth: 3, borderColor: p.card, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, elevation: 3 }}
      />
    </View>
  );
}
