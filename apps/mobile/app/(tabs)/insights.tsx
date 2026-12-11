import { View } from 'react-native';
import { Text } from '../../components/text';
import { formatMoney } from '@tijori/core';
import { Bar, Card, Empty, Row, Screen } from '../../components/ui';
import { useRouter } from 'expo-router';
import { useAppState } from '../../lib/app-state';
import { CURRENCY_NAME, localDate } from '../../lib/present';
import { spendByCurrency } from '../../lib/spend';
import { changeLabel, monthCompare } from '../../lib/trends';
import { categoryLook, tone, useTheme } from '../../lib/theme';
import { IconTile } from '../../components/ui';

/** Spend by category, one card per currency. Currencies never mix. */
export default function Insights() {
  const { p } = useTheme();
  const router = useRouter();
  const { store, categories, version } = useAppState();
  void version;
  const groups = spendByCurrency(store.entries());
  const compare = monthCompare(store.entries(), localDate(new Date()));

  return (
    <Screen title="Insights">
      <Card>
        <Row testID="insights.budgets" icon="insights" iconTone="purple" title="Budgets" meta="Monthly limit per category" chevron onPress={() => router.replace('/budgets')} />
        <Row testID="insights.subs" icon="stream" iconTone="pink" title="Subscriptions" meta="Charges that repeat, and the ones that got dearer" chevron onPress={() => router.push('/subscriptions')} />
        <Row testID="insights.wrap" icon="gift" iconTone="purple" title="Month wrap" meta="Your month as a story to swipe and share" chevron onPress={() => router.push('/wrap')} />
        <Row testID="insights.calendar" icon="calendar" iconTone="blue" title="Spending calendar" meta="Every day of the month, heat by spend" chevron onPress={() => router.push('/calendar')} />
        <Row testID="insights.review" icon="income" iconTone="green" title="Year in review" meta="What you saved, earned and spent this year" chevron onPress={() => router.push('/year-review')} />
        <Row testID="insights.report" icon="doc" iconTone="orange" title="Report" meta="PDF, web page, text for Claude, CSV for your CA" chevron onPress={() => router.push('/report')} last />
      </Card>
      {compare.map((g) => {
        const up = g.nowMinor > g.beforeMinor;
        const label = changeLabel(g.nowMinor, g.beforeMinor);
        const top = Math.max(1, ...g.rows.map((r) => Math.max(r.nowMinor, r.beforeMinor)));
        return (
          <View key={`cmp.${g.currency}`} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginTop: 4 }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>This month so far</Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{g.currency}</Text>
            </View>
            <Card testID={`insights.compare.${g.currency}`} style={{ padding: 16, gap: 14 }}>
              <View style={{ gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Text style={{ fontSize: 26, fontWeight: '800', letterSpacing: -0.5, color: p.text }}>{formatMoney({ minor: g.nowMinor, currency: g.currency })}</Text>
                  {label ? <Text style={{ fontSize: 14, fontWeight: '700', color: label === 'Same' || label === 'New' ? p.sub : up ? p.neg : p.pos }}>{label}</Text> : null}
                </View>
                <Text style={{ fontSize: 13, color: p.sub }}>{g.beforeMinor > 0 ? `${formatMoney({ minor: g.beforeMinor, currency: g.currency })} by this day last month` : 'Nothing spent by this day last month'}</Text>
              </View>
              {g.rows.slice(0, 6).map((r) => {
                const look = categoryLook(r.categoryId);
                const t = tone(p, look.tone);
                const ch = changeLabel(r.nowMinor, r.beforeMinor);
                return (
                  <View key={r.categoryId} style={{ gap: 5 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: '500', color: p.text }}>
                        {categories.find((c) => c.id === r.categoryId)?.name ?? (r.categoryId === 'uncategorized' ? 'No category' : r.categoryId)}
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: ch === 'Same' || ch === 'New' || !ch ? p.sub : r.nowMinor > r.beforeMinor ? p.neg : p.pos }}>{ch}</Text>
                      <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{formatMoney({ minor: r.nowMinor, currency: g.currency })}</Text>
                    </View>
                    <Bar pct={Math.max(r.nowMinor ? 3 : 0, Math.round((r.nowMinor / top) * 100))} color={t.fg} />
                    <View style={{ opacity: 0.45 }}>
                      <Bar pct={Math.max(r.beforeMinor ? 3 : 0, Math.round((r.beforeMinor / top) * 100))} color={p.sub} />
                    </View>
                  </View>
                );
              })}
              <Text style={{ fontSize: 12, color: p.sub }}>Coloured bar: this month. Grey bar: same days last month.</Text>
            </Card>
          </View>
        );
      })}
      {groups.length > 0 ? <Text style={{ marginTop: 4, marginHorizontal: 4, fontSize: 20, fontWeight: '700', color: p.text }}>All time</Text> : null}
      {groups.length === 0 ? (
        <Empty title="No spending yet" body="Save a few expenses and your categories show up here." />
      ) : (
        groups.map((group) => {
          const total = group.rows.reduce((s, r) => s + r.minor, 0);
          const max = group.rows[0]?.minor ?? 1;
          return (
            <View key={group.currency} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginTop: 4 }}>
                <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{CURRENCY_NAME[group.currency] ?? group.currency}</Text>
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.sub }}>{formatMoney({ minor: total, currency: group.currency })}</Text>
              </View>
              <Card style={{ paddingVertical: 6 }}>
                {group.rows.map(({ categoryId, minor }) => {
                  const look = categoryLook(categoryId);
                  const t = tone(p, look.tone);
                  return (
                    <View key={categoryId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                      <IconTile name={look.icon} tint={look.tone} />
                      <View style={{ flex: 1, gap: 6 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{categories.find((c) => c.id === categoryId)?.name ?? categoryId}</Text>
                          <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{formatMoney({ minor, currency: group.currency })}</Text>
                        </View>
                        <Bar pct={Math.max(4, Math.round((minor / max) * 100))} color={t.fg} />
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>
          );
        })
      )}
    </Screen>
  );
}
