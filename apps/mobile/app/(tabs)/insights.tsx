import { View } from 'react-native';
import { Text } from '../../components/text';
import { formatMoney } from '@tijori/core';
import { Bar, Card, Empty, Row, Screen } from '../../components/ui';
import { useRouter } from 'expo-router';
import { useAppState } from '../../lib/app-state';
import { CURRENCY_NAME } from '../../lib/present';
import { spendByCurrency } from '../../lib/spend';
import { categoryLook, tone, useTheme } from '../../lib/theme';
import { IconTile } from '../../components/ui';

/** Spend by category, one card per currency. Currencies never mix. */
export default function Insights() {
  const { p } = useTheme();
  const router = useRouter();
  const { store, categories, version } = useAppState();
  void version;
  const groups = spendByCurrency(store.entries());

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
