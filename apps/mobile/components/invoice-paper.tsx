import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from './text';
import { PAGE, type Op } from '../lib/invoice/layout';

/**
 * The invoice on screen: the same pages the PDF has, drawn from the same list of instructions and scaled to fit.
 * What you see here is what gets sent.
 */
export function InvoicePaper({ pages, maxWidth = 620, testID }: { pages: readonly (readonly Op[])[]; maxWidth?: number; testID?: string }) {
  const [room, setRoom] = useState(0);
  const w = Math.min(room, maxWidth);
  const k = w / PAGE.w;
  return (
    <View testID={testID} onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ alignItems: 'center', gap: 14 }}>
      {w > 0
        ? pages.map((ops, n) => (
            <View
              key={n}
              testID={testID ? `${testID}.page.${n + 1}` : undefined}
              style={{ width: w, height: PAGE.h * k, backgroundColor: '#FFFFFF', borderRadius: 4, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 5 }}
            >
              {ops.map((o, i) => {
                if (o.t === 'rect') return <View key={i} style={{ position: 'absolute', left: o.x * k, top: o.y * k, width: o.w * k, height: o.h * k, backgroundColor: o.color }} />;
                if (o.t === 'line') return <View key={i} style={{ position: 'absolute', left: o.x1 * k, top: o.y1 * k - (o.w * k) / 2, width: (o.x2 - o.x1) * k, height: Math.max(0.5, o.w * k), backgroundColor: o.color }} />;
                const size = o.size * k;
                // y is the baseline. A line box this tall puts the baseline about four fifths of the way down.
                const box = size * 1.2;
                const top = o.y * k - box * 0.8;
                return (
                  <Text
                    key={i}
                    numberOfLines={1}
                    allowFontScaling={false}
                    style={[
                      { position: 'absolute', top, fontSize: size, lineHeight: box, color: o.color ?? '#000000', fontWeight: o.bold ? '700' : '400', fontFamily: Platform.OS === 'web' ? 'Helvetica, Arial, sans-serif' : undefined },
                      o.align === 'r' ? { right: (PAGE.w - o.x) * k, textAlign: 'right' } : { left: o.x * k },
                    ]}
                  >
                    {o.text}
                  </Text>
                );
              })}
            </View>
          ))
        : null}
    </View>
  );
}
