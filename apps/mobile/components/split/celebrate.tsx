import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Confetti } from '../confetti';
import { Enter } from '../motion';
import { Text } from '../text';
import { useTheme } from '../../lib/theme';

/**
 * A short party for settling to zero: confetti and a note. People who asked their phone for less motion get the note only.
 * Change `burst` (1, 2, 3...) to fire it again.
 */
export function Celebrate({ burst, label }: { burst: number; label: string }) {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const [calm, setCalm] = useState(false);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setCalm(!!v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!burst) return undefined;
    setShown(burst);
    if (!calm) return undefined;
    const id = setTimeout(() => setShown(0), 2600);
    return () => clearTimeout(id);
  }, [burst, calm]);
  const done = useCallback(() => setShown(0), []);
  if (!shown) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {calm ? null : <Confetti burst={shown} onDone={done} colors={[p.accent, p.pos, '#FFD166', '#FFFFFF', '#FF8AC6']} />}
      <Enter style={{ position: 'absolute', top: insets.top + 12, alignSelf: 'center' }}>
        <View
          testID="split.celebrate"
          style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22, backgroundColor: p.toastBg, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.toastFg }}>{label}</Text>
        </View>
      </Enter>
    </View>
  );
}
