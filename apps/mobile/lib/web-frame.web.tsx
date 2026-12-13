import type { ReactNode } from 'react';
import { Dimensions, View } from 'react-native';
import { useTheme } from './theme';

/** On a wide screen the web app is a phone-wide column, so every page looks as it does on the phone. */
export const FRAME_WIDTH = 480;

// Every page sizes its art from the window: tell them the column's width, not the monitor's.
type Dim = { width: number; height: number; scale: number; fontScale: number };
const clamp = (d: Dim): Dim => (d.width > FRAME_WIDTH ? { ...d, width: FRAME_WIDTH } : d);
const D = Dimensions as unknown as {
  get(k: 'window' | 'screen'): Dim;
  addEventListener(type: 'change', fn: (e: { window: Dim; screen: Dim }) => void): { remove(): void };
  __framed?: boolean;
};
if (!D.__framed) {
  D.__framed = true;
  const get = D.get.bind(D);
  const listen = D.addEventListener.bind(D);
  D.get = (k) => (k === 'window' ? clamp(get(k)) : get(k));
  D.addEventListener = (type, fn) => listen(type, (e) => fn({ ...e, window: clamp(e.window) }));
}

/** A centred column, the phone's width, over the app's own backdrop colour. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { p } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: p.dark ? '#050807' : '#D9D6CE', alignItems: 'center' }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: FRAME_WIDTH,
          overflow: 'hidden',
          backgroundColor: p.bg,
          // a soft edge where the column meets the backdrop on a wide screen
          boxShadow: '0 0 40px rgba(0,0,0,0.18)',
        }}
      >
        {children}
      </View>
    </View>
  );
}
