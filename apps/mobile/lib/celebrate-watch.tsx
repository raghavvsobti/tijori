import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatMoney } from '@tijori/core';
import { Confetti } from '../components/confetti';
import { Enter } from '../components/motion';
import { useAppState } from './app-state';
import { CELEBRATE_KEY, biggest, freshIncome } from './celebrate';
import { nowLocal } from './clock';
import { usePersisted } from './persisted';
import { useTheme } from './theme';

/** Confetti and a "money in" note whenever salary or any income lands. Income already there when the app opens
 *  does not count; only what arrives while it runs (SMS read on opening included, since that comes a moment later). */
export function IncomeCelebration() {
  const { store, settings, version } = useAppState();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const [on] = usePersisted<boolean>(settings, CELEBRATE_KEY, true);
  const seen = useRef<Set<string> | null>(null);
  const [burst, setBurst] = useState<{ n: number; label: string } | null>(null);

  useEffect(() => {
    const incomes = store.entries().filter((e) => e.kind === 'income');
    if (!seen.current) {
      // first look: everything already saved is old news
      seen.current = new Set(incomes.map((e) => e.id));
      return;
    }
    const fresh = freshIncome(incomes, seen.current, nowLocal());
    incomes.forEach((e) => seen.current!.add(e.id));
    const top = biggest(fresh);
    if (!on || !top) return;
    const what = top.merchant && top.merchant !== 'Interest' ? top.merchant : top.merchant === 'Interest' ? 'Interest' : 'Money in';
    setBurst((b) => ({ n: (b?.n ?? 0) + 1, label: `${what} · +${formatMoney(top.money)}` }));
  }, [version, store, on]);

  const done = useCallback(() => setBurst(null), []);
  if (!burst) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Confetti burst={burst.n} onDone={done} />
      <Enter style={{ position: 'absolute', top: insets.top + 12, alignSelf: 'center' }}>
        <View
          testID="celebrate.note"
          style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22, backgroundColor: p.toastBg, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.toastFg }}>{burst.label}</Text>
        </View>
      </Enter>
    </View>
  );
}
