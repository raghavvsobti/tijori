import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatMoney, type CurrencyCode } from '@tijori/core';
import { useAppState } from '../lib/app-state';
import { nowLocal } from '../lib/clock';
import { uuid } from '../lib/ids';
import type { Market } from '../lib/investments';
import { MARKET_CURRENCY } from '../lib/investments';
import { WATCH_KEY, addWatch, dayChange, fxRate, per10g, refreshWatch, type Watch } from '../lib/market';
import { METAL_RATES_KEY, type MetalRates } from '../lib/metals';
import { readJson, usePersisted } from '../lib/persisted';
import { syncMetals } from '../lib/price-sync';
import type { Fetcher } from '../lib/prices';
import { useTheme } from '../lib/theme';
import { AvoidKeyboard, Chip, Icon, noOutline } from './ui';
import { Text, TextInput } from './text';

const LIVE_MS = 60_000;
const money = (major: number | null, currency: CurrencyCode) => (major === null ? '—' : formatMoney({ minor: Math.round(major * 100), currency }));
const clock = (at?: string) => (at ? at.slice(11, 16) : '');

/**
 * The drawer behind the wall: swipe past the first or last tab and it slides in from that side.
 * Live rates while it is open, refreshed every minute: AED to INR, gold and silver per 10 grams in Dubai and
 * Chandigarh, and the stocks you follow.
 */
export function MarketDrawer({ open, side, onClose }: { open: boolean; side: 'left' | 'right'; onClose: () => void }) {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { settings, version } = useAppState();
  void version;
  const panelW = Math.min(width * 0.9, 440);
  const off = side === 'left' ? -panelW : panelW;
  const x = useRef(new Animated.Value(off)).current;
  const [shown, setShown] = useState(open);
  const [rates, setRates] = useState<MetalRates | null>(() => readJson<MetalRates | null>(settings, METAL_RATES_KEY, null));
  const [watch, setWatch] = usePersisted<Watch[]>(settings, WATCH_KEY, []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [aed, setAed] = useState('100');
  const [sym, setSym] = useState('');
  const [market, setMarket] = useState<Market>('India');

  useEffect(() => {
    if (open) {
      setShown(true);
      x.setValue(off);
      Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 16, bounciness: 4 }).start();
    } else if (shown) {
      Animated.timing(x, { toValue: off, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => setShown(false));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    setBusy(true);
    const before = nowLocal();
    const fetcher = fetch as unknown as Fetcher;
    const [r, list] = await Promise.all([syncMetals(settings, ['AED', 'INR'], true, fetcher), refreshWatch(readJson<Watch[]>(settings, WATCH_KEY, []), fetcher, nowLocal())]);
    setFailed(!r || r.at < before);
    if (r) setRates(r);
    // keep any stock added while prices were loading
    const latest = readJson<Watch[]>(settings, WATCH_KEY, []);
    const byId = new Map(list.map((w) => [w.id, w]));
    setWatch(latest.map((w) => byId.get(w.id) ?? w));
    setBusy(false);
  }, [settings, setWatch]);

  // live while open
  useEffect(() => {
    if (!open) return undefined;
    void refresh();
    const t = setInterval(() => void refresh(), LIVE_MS);
    return () => clearInterval(t);
  }, [open, refresh]);

  // drag the panel back toward its wall to close it
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && (side === 'left' ? g.dx < 0 : g.dx > 0),
      onPanResponderMove: (_, g) => x.setValue(side === 'left' ? Math.min(0, g.dx) : Math.max(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > panelW * 0.3 || Math.abs(g.vx) > 0.6) onClose();
        else Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 0 }).start();
      },
    }),
  ).current;

  if (!shown) return null;
  const inr = fxRate(rates, 'AED', 'INR');
  const typed = Number(aed.replace(/,/g, ''));
  const scrim = x.interpolate({ inputRange: side === 'left' ? [off, 0] : [0, off], outputRange: side === 'left' ? [0, 1] : [1, 0], extrapolate: 'clamp' });
  const up = (n: number | null) => (n === null ? p.sub : n >= 0 ? p.pos : p.neg);

  const cell = { flex: 1, minWidth: 0, alignItems: 'flex-end' as const, paddingLeft: 6 };
  const metalRow = (label: string, metal: 'Gold' | 'Silver', share: number, last = false) => (
    <View key={label} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: last ? 0 : 0.5, borderColor: p.line }}>
      <Text style={{ width: 70, fontSize: 14, fontWeight: '600', color: p.text }}>{label}</Text>
      <View style={cell}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
          {money(per10g(rates, metal, 'dubai', share), 'AED')}
        </Text>
      </View>
      <View style={cell}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
          {money(per10g(rates, metal, 'chandigarh', share), 'INR')}
        </Text>
      </View>
    </View>
  );
  const box = { backgroundColor: p.card, borderRadius: 20, borderWidth: p.modern ? 1 : 0, borderColor: p.line, padding: 16, gap: 8 };
  const label = { fontSize: 12, fontWeight: '700' as const, letterSpacing: 1.2, textTransform: 'uppercase' as const, color: p.sub };

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: p.scrim, opacity: scrim }}>
        <Pressable testID="market.close" accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        testID="market.drawer"
        {...pan.panHandlers}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          [side]: 0,
          width: panelW,
          backgroundColor: p.bg,
          transform: [{ translateX: x }],
          borderTopRightRadius: side === 'left' ? 28 : 0,
          borderBottomRightRadius: side === 'left' ? 28 : 0,
          borderTopLeftRadius: side === 'right' ? 28 : 0,
          borderBottomLeftRadius: side === 'right' ? 28 : 0,
          overflow: 'hidden',
        }}
      >
        <AvoidKeyboard>
          <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 24, paddingHorizontal: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: p.text }}>Markets</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: failed ? p.neg : p.pos }} />
                  <Text style={{ fontSize: 13, color: p.sub }}>{failed ? `Offline. Last rates at ${clock(rates?.at) || '—'}` : `Live, every minute · ${clock(rates?.at)}`}</Text>
                </View>
              </View>
              <Pressable
                testID="market.refresh"
                accessibilityLabel="Refresh"
                onPress={() => void refresh()}
                hitSlop={8}
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}
              >
                {busy ? <ActivityIndicator color={p.text} /> : <Icon name="refresh" size={18} color={p.text} />}
              </Pressable>
            </View>

            <View testID="market.fx" style={box}>
              <Text style={label}>AED to INR</Text>
              <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>{inr ? `1 AED = Rs ${inr.toFixed(3)}` : '—'}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: p.fill, borderRadius: 14, paddingHorizontal: 12, height: 46 }}>
                  <Text style={{ fontSize: 15, color: p.sub, marginRight: 6 }}>AED</Text>
                  <TextInput testID="market.aed" value={aed} onChangeText={setAed} keyboardType="decimal-pad" style={[{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: '700', color: p.text }, noOutline]} />
                </View>
                <Icon name="transfer" size={18} color={p.sub} />
                <View style={{ flex: 1, height: 46, borderRadius: 14, backgroundColor: p.fill, justifyContent: 'center', paddingHorizontal: 12 }}>
                  <Text testID="market.inr" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 17, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
                    {inr && Number.isFinite(typed) ? money(typed * inr, 'INR') : '—'}
                  </Text>
                </View>
              </View>
            </View>

            <View testID="market.metals" style={box}>
              <View style={{ flexDirection: 'row' }}>
                <Text style={[label, { width: 70 }]}>10 g</Text>
                <Text style={[label, cell, { textAlign: 'right' }]}>Dubai</Text>
                <Text style={[label, cell, { textAlign: 'right' }]}>Chandigarh</Text>
              </View>
              {metalRow('Gold 24K', 'Gold', 1)}
              {metalRow('Gold 22K', 'Gold', 0.916)}
              {metalRow('Silver 999', 'Silver', 0.999, true)}
              <Text style={{ fontSize: 12, lineHeight: 17, color: p.sub }}>Live world price. Chandigarh adds India’s 6% duty and 3% GST. Shops add their making charge, so the board price runs a little higher.</Text>
            </View>

            <View testID="market.watch" style={box}>
              <Text style={label}>Stocks you follow</Text>
              {watch.length === 0 ? <Text style={{ fontSize: 14, color: p.sub }}>Add a symbol below, like RELIANCE, EMAAR or AAPL.</Text> : null}
              {watch.map((w, i) => {
                const ch = dayChange(w);
                return (
                  <View key={w.id} testID={`market.watch.${w.symbol}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === watch.length - 1 ? 0 : 0.5, borderColor: p.line }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: p.text }}>
                        {w.symbol}
                      </Text>
                      <Text style={{ fontSize: 12, color: p.sub }}>{w.market === 'UAE' ? 'Dubai' : w.market}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>{w.priceMinor ? formatMoney({ minor: w.priceMinor, currency: MARKET_CURRENCY[w.market] }) : '—'}</Text>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: up(ch), fontVariant: ['tabular-nums'] }}>{ch === null ? ' ' : `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%`}</Text>
                    </View>
                    <Pressable testID={`market.unwatch.${w.symbol}`} accessibilityLabel={`Stop following ${w.symbol}`} hitSlop={8} onPress={() => setWatch(watch.filter((x) => x.id !== w.id))}>
                      <Icon name="close" size={16} color={p.sub} />
                    </Pressable>
                  </View>
                );
              })}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                {(['India', 'UAE', 'US'] as Market[]).map((m) => (
                  <Chip key={m} label={m === 'UAE' ? 'Dubai' : m} on={market === m} onPress={() => setMarket(m)} testID={`market.mkt.${m}`} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  testID="market.symbol"
                  value={sym}
                  onChangeText={setSym}
                  placeholder="Symbol"
                  placeholderTextColor={p.chev}
                  autoCapitalize="characters"
                  style={[{ flex: 1, minWidth: 0, height: 44, borderRadius: 14, backgroundColor: p.fill, paddingHorizontal: 12, fontSize: 16, color: p.text }, noOutline]}
                />
                <Pressable
                  testID="market.add"
                  onPress={() => {
                    if (!sym.trim()) return;
                    setWatch(addWatch(watch, sym, market, uuid()));
                    setSym('');
                    setTimeout(() => void refresh(), 50);
                  }}
                  style={{ height: 44, paddingHorizontal: 18, borderRadius: 14, backgroundColor: p.text, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '700', color: p.bg }}>Follow</Text>
                </Pressable>
              </View>
            </View>
            <Text style={{ fontSize: 12, color: p.sub, textAlign: 'center' }}>Swipe {side === 'left' ? 'left' : 'right'} to close</Text>
          </ScrollView>
        </AvoidKeyboard>
      </Animated.View>
    </Modal>
  );
}
