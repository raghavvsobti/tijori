import { forwardRef, useImperativeHandle } from 'react';
import { View } from 'react-native';
import type { WrapSlide } from '../lib/wrap';
import { Text } from './text';

export interface WrapCardHandle {
  png: () => Uint8Array | null;
}

/** The web build and tests: the same card in plain views. wrap-card.native.tsx draws it in Skia on the phone. */
export const WrapCard = forwardRef<WrapCardHandle, { slide: WrapSlide; index: number; count: number; width: number; height: number; plate: string; ink: string; accent: string; active: boolean }>(function WrapCard(
  { slide, index, count, width, height, plate, ink, accent },
  handle,
) {
  useImperativeHandle(handle, () => ({ png: () => null }));
  return (
    <View testID={`wrap.card.${slide.key}`} style={{ width, height, borderRadius: 28, backgroundColor: plate, padding: 26, justifyContent: 'center', gap: 10 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', letterSpacing: 1.4, textTransform: 'uppercase', color: ink, opacity: 0.72 }}>{slide.eyebrow}</Text>
      <Text testID={`wrap.big.${slide.key}`} numberOfLines={3} adjustsFontSizeToFit style={{ fontSize: 44, fontWeight: '800', letterSpacing: -1, color: ink }}>
        {slide.big}
      </Text>
      <View style={{ width: 44, height: 4, backgroundColor: accent }} />
      <Text style={{ fontSize: 18, lineHeight: 24, color: ink, opacity: 0.86 }}>{slide.line}</Text>
      <Text style={{ position: 'absolute', right: 26, bottom: 26, fontSize: 12, fontWeight: '600', color: ink, opacity: 0.6 }}>
        {index + 1} / {count}
      </Text>
    </View>
  );
});
