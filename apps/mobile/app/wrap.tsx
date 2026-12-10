import { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { CurrencyCode } from '@tijori/core';
import { Text } from '../components/text';
import { Chip, Icon, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { WrapCard, type WrapCardHandle } from '../components/wrap-card';
import { useAppState } from '../lib/app-state';
import { withoutLock } from '../lib/lock-hold';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';
import { monthTitle, shiftMonth, wrapSlides, wrapStats } from '../lib/wrap';

/** The month as a story: one fact a card, swipe through, share any card as a picture. */
export default function Wrap() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { store, categories, accounts, version } = useAppState();
  const today = todayIso();
  const currencies = useMemo(() => [...new Set(accounts.map((a) => a.currency))], [accounts]);
  const [currency, setCurrency] = useState<CurrencyCode | undefined>(currencies[0]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [at, setAt] = useState(0);
  const [msg, setMsg] = useState('');
  const cards = useRef<Record<number, WrapCardHandle | null>>({});
  const cur = currency ?? currencies[0] ?? 'AED';
  const slides = useMemo(() => wrapSlides(wrapStats(store.entries(), categories, cur, month, today), cur, month), [store, categories, cur, month, today, version]);
  const w = Math.min(width, 520) - 32;
  const h = Math.round(w * 1.22);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const go = (m: string, c = cur) => {
    setMonth(m);
    setCurrency(c);
    setAt(0);
    setMsg('');
  };

  const share = async () => {
    setMsg('');
    try {
      const bytes = cards.current[at]?.png();
      if (!bytes) return setMsg('Sharing a card as a picture works in the phone app.');
      const f = new File(Paths.cache, `Tijori ${monthTitle(month)} ${at + 1}.png`);
      if (f.exists) f.delete();
      f.create();
      f.write(bytes);
      await withoutLock(() => Sharing.shareAsync(f.uri, { mimeType: 'image/png', dialogTitle: `Tijori ${monthTitle(month)}` }));
    } catch {
      setMsg('Could not share the card. Try again.');
    }
  };

  return (
    <SheetScreen testID="wrap.screen" title="Month wrap" left={<NavLink testID="wrap.back" label="Close" onPress={close} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable testID="wrap.prev" accessibilityLabel="Month before" hitSlop={10} onPress={() => go(shiftMonth(month, -1))} style={{ padding: 6, transform: [{ rotate: '180deg' }] }}>
          <Icon name="chevron" size={18} color={p.text} width={2.4} />
        </Pressable>
        <Text testID="wrap.month" style={{ fontSize: 17, fontWeight: '700', color: p.text }}>
          {monthTitle(month)}
        </Text>
        <Pressable testID="wrap.next" accessibilityLabel="Month after" hitSlop={10} disabled={month >= today.slice(0, 7)} onPress={() => go(shiftMonth(month, 1))} style={{ padding: 6, opacity: month >= today.slice(0, 7) ? 0.3 : 1 }}>
          <Icon name="chevron" size={18} color={p.text} width={2.4} />
        </Pressable>
      </View>
      {currencies.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {currencies.map((c) => (
            <Chip key={c} testID={`wrap.cur.${c}`} label={c} on={c === cur} onPress={() => go(month, c)} />
          ))}
        </View>
      ) : null}

      <ScrollView
        key={`${month}.${cur}`}
        horizontal
        pagingEnabled={Platform.OS !== 'web'}
        snapToInterval={w + 12}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setAt(Math.max(0, Math.min(slides.length - 1, Math.round(e.nativeEvent.contentOffset.x / (w + 12)))))}
        contentContainerStyle={{ gap: 12 }}
        style={{ marginHorizontal: -16, paddingHorizontal: 16 }}
      >
        {slides.map((s, i) => (
          <WrapCard
            key={`${month}.${cur}.${s.key}`}
            ref={(r) => {
              cards.current[i] = r;
            }}
            slide={s}
            index={i}
            count={slides.length}
            width={w}
            height={h}
            plate={p.hero[0]}
            ink={p.onHero}
            accent={p.accent}
            active={i === at}
          />
        ))}
        <View style={{ width: 16 }} />
      </ScrollView>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        {slides.map((s, i) => (
          <View key={s.key} style={{ width: i === at ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === at ? p.text : p.chev }} />
        ))}
      </View>
      <PrimaryButton testID="wrap.share" label="Share this card" onPress={() => void share()} />
      {msg ? (
        <Text testID="wrap.msg" style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
          {msg}
        </Text>
      ) : null}
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Swipe for the next card. A shared card is a picture with your real numbers on it. Moves between your own accounts are left out.</Text>
    </SheetScreen>
  );
}
