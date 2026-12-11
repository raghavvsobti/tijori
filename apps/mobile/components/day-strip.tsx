import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { useTheme } from '../lib/theme';
import { streakLine, type Strip } from '../lib/streak';
import { Text } from './text';
import { Card } from './ui';

const DAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Two weeks as a row of bars on Home. Each bar grows in turn. Tap a day to open it on the calendar. */
export function DayStrip({ strip, currency, onDay, hidden }: { strip: Strip; currency: CurrencyCode; onDay: (key: string) => void; hidden?: boolean }) {
  const { p } = useTheme();
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [grow, strip.days.length]);
  const top = Math.max(strip.capMinor, ...strip.days.map((d) => d.spentMinor));
  const H = 44;
  return (
    <Card testID="home.strip" style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Last 14 days</Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {strip.quiet} no-spend day{strip.quiet === 1 ? '' : 's'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text testID="home.strip.streak" style={{ fontSize: 30, fontWeight: '800', letterSpacing: -0.5, color: strip.streak ? p.text : p.neg }}>
          {strip.streak}
        </Text>
        <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>day streak</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
        {strip.days.map((d, i) => {
          const h = d.mark === 'none' ? 5 : Math.max(8, Math.round((d.spentMinor / top) * H));
          const color = d.mark === 'over' ? p.neg : d.mark === 'under' ? p.accent : p.track;
          const from = i / (strip.days.length + 4);
          const scale = grow.interpolate({ inputRange: [0, from, Math.min(1, from + 0.3), 1], outputRange: [0.05, 0.05, 1, 1] });
          const date = new Date(`${d.key}T12:00:00`);
          return (
            <Pressable
              key={d.key}
              testID={`home.strip.${d.key}`}
              onPress={() => onDay(d.key)}
              accessibilityLabel={`${d.key}, ${d.mark === 'none' ? 'nothing spent' : d.mark === 'over' ? 'over' : 'inside'}`}
              style={{ flex: 1, alignItems: 'center', gap: 4 }}
            >
              <View style={{ height: H, justifyContent: 'flex-end', alignSelf: 'stretch' }}>
                <Animated.View style={{ height: h, borderRadius: 4, backgroundColor: color, transformOrigin: 'bottom', transform: [{ scaleY: scale }] }} />
              </View>
              <Text style={{ fontSize: 10, fontWeight: d.today ? '800' : '500', color: d.today ? p.accent : p.sub }}>{DAY[date.getDay()]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ fontSize: 13, color: p.sub }}>
        {streakLine(strip)}
        {hidden ? '' : ` A day counts up to ${formatMoney(money(strip.capMinor, currency))}.`}
      </Text>
    </Card>
  );
}
