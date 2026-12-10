import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { formatMoney, money } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { balanceAsOf } from '../lib/clock';
import { GOALS_KEY, accountBalances, goalView, linkedMinor, planLine, type Goal } from '../lib/goals';
import { DEPOSITS_KEY, type Deposit } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { GlowRing, GoldShelf, HAS_FX } from '../components/fx';
import { tone, useTheme } from '../lib/theme';

function Ring({ pct, color, size = 56 }: { pct: number; color: string; size?: number }) {
  const { p } = useTheme();
  if (p.modern && HAS_FX) return <GlowRing pct={pct} color={color} track={p.track} size={size} label={`${pct}%`} labelColor={p.text} />;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const len = (Math.max(0, Math.min(100, pct)) / 100) * c;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.track} strokeWidth={stroke} />
      {len > 0 ? <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${len} ${c - len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /> : null}
      <SvgText x={size / 2} y={size / 2 + 4.5} fontSize={13} fontWeight="700" fill={p.text} textAnchor="middle">
        {`${pct}%`}
      </SvgText>
    </Svg>
  );
}

/** Savings goals: progress, on-track status and the monthly plan for each. */
export default function Goals() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts, store, version } = useAppState();
  void version;
  const [goals] = usePersisted<Goal[]>(settings, GOALS_KEY, []);
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const balances = accountBalances(accounts, store.entries(), balanceAsOf());
  const today = todayIso();
  const [shelfW, setShelfW] = useState(0);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));
  const add = () => router.push('/goal');

  return (
    <SheetScreen testID="goals.screen" title="Savings goals" left={<NavLink testID="goals.back" label="Wealth" onPress={close} />} right={<CircleButton testID="goals.add" icon="plus" label="New goal" onPress={add} />}>
      {goals.length === 0 ? (
        <Card>
          <Empty title="No goals yet" body="Save for a car, a trip or a rainy day. Tijori shows what to put away each month." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="goals.empty.add" label="New goal" onPress={add} />
          </View>
        </Card>
      ) : (
        <>
          {p.modern && HAS_FX ? (
            <View testID="goals.shelf" accessible accessibilityLabel={`${goals.length} goals as gold bars`} onLayout={(e) => setShelfW(e.nativeEvent.layout.width)}>
              <GoldShelf width={shelfW} wall={p.hero[0]} bars={goals.map((g) => ({ key: g.id, pct: goalView(g, linkedMinor(g, deposits, balances, today), today).pct }))} />
            </View>
          ) : null}
          {goals.map((g) => {
            const v = goalView(g, linkedMinor(g, deposits, balances, today), today);
            const fmt = (m: number) => formatMoney(money(m, g.currency));
            const st = v.status;
            const color = st.kind === 'done' ? p.pos : st.kind === 'behind' ? tone(p, 'orange').fg : p.accent;
            const status = st.kind === 'done' ? 'Done' : st.kind === 'behind' ? `Behind by ${fmt(st.byMinor)}` : st.kind === 'on-track' ? 'On track' : '';
            return (
              <Pressable key={g.id} testID={`goals.card.${g.id}`} onPress={() => router.push({ pathname: '/goal', params: { id: g.id } })}>
                <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Ring pct={v.pct} color={color} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, fontWeight: '600', color: p.text }}>
                        {g.name}
                      </Text>
                      {status ? <Text style={{ fontSize: 13, fontWeight: '600', color }}>{status}</Text> : null}
                    </View>
                    <Text style={{ fontSize: 15, color: p.text, fontVariant: ['tabular-nums'] }}>
                      <Text style={{ fontWeight: '700' }}>{fmt(v.saved)}</Text>
                      <Text style={{ color: p.sub }}> of {fmt(g.targetMinor)}</Text>
                    </Text>
                    <Text numberOfLines={2} style={{ fontSize: 13, color: p.sub }}>
                      {planLine(g, v, today)}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </>
      )}
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Each goal stays in its own currency. Money you move to a goal counts as a transfer, not spending.</Text>
    </SheetScreen>
  );
}
