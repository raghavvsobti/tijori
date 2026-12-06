import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, CircleButton, Empty, IconTile, PrimaryButton, Row, Screen, Segmented } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { BUDGETS_KEY, usePersisted, type Budget } from '../../lib/persisted';
import { budgetRows, budgetTotal, daysLeftInMonth } from '../../lib/plans';
import { monthName } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

/** Budgets tab. A budget is a monthly amount for one category and currency. It never moves money:
 *  each expense in that category comes off the budget and off the account it was paid from. */
export default function Budgets() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, categories, store, settings, netWorthByCurrency, version } = useAppState();
  void version;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [cur, setCur] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const rows = budgetRows(budgets, store.entries(), cur);
  const total = budgetTotal(rows);
  const now = new Date();
  const left = daysLeftInMonth(now);
  const fmt = (minor: number) => formatMoney(money(minor, cur));
  const bare = (minor: number) => fmt(minor).replace(cur, '').trim();
  const addNew = () => router.push('/budget');

  return (
    <Screen testID="budgets.screen" title="Budgets" actions={<CircleButton testID="budgets.add" icon="plus" label="New budget" onPress={addNew} />}>
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={cur} onChange={setCur} /> : null}

      {rows.length === 0 ? (
        <Card>
          <Empty title={`No ${cur} budgets yet`} body="Set a monthly amount for fuel, groceries, or anything you name." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="budgets.empty-add" label="New budget" onPress={addNew} />
          </View>
        </Card>
      ) : (
        <>
          <Card style={{ padding: 16, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
                {monthName(now)} · {cur}
              </Text>
              <Text style={{ fontSize: 13, color: p.sub }}>
                {left} day{left === 1 ? '' : 's'} left
              </Text>
            </View>
            <Text testID="budgets.left" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: total.spent > total.limit ? p.neg : p.text }}>
              {fmt(Math.abs(total.limit - total.spent))}
            </Text>
            <Text style={{ fontSize: 15, color: p.sub, marginTop: -4 }}>{total.spent > total.limit ? 'over budget' : `left of ${fmt(total.limit)}`}</Text>
            <Bar pct={total.pct} color={total.pct >= 100 ? p.neg : total.pct >= 80 ? tone(p, 'orange').fg : p.on} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
              <Text style={{ fontSize: 13, color: p.sub }}>Balance now</Text>
              <Text testID="budgets.balance" style={{ fontSize: 13, fontWeight: '600', color: p.text }}>
                {fmt(netWorthByCurrency[cur] ?? 0)}
              </Text>
            </View>
          </Card>

          <Card>
            {rows.map((r, i) => {
              const look = categoryLook(r.categoryId);
              const over = r.status === 'over';
              const color = over ? p.neg : r.status === 'warn' ? tone(p, 'orange').fg : tone(p, look.tone).fg;
              const name = categories.find((c) => c.id === r.categoryId)?.name ?? r.categoryId;
              return (
                <View key={r.categoryId} style={{ borderBottomWidth: i === rows.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                  <Row
                    testID={`budgets.row.${name}`}
                    leading={<IconTile name={look.icon} tint={look.tone} />}
                    title={name}
                    meta={`${bare(r.spent)} of ${bare(r.limit)} spent`}
                    value={over ? `${fmt(r.spent - r.limit)} over` : `${fmt(r.limit - r.spent)} left`}
                    valueColor={over ? p.neg : p.text}
                    chevron
                    onPress={() => router.push({ pathname: '/budget', params: { category: r.categoryId, currency: cur } })}
                    last
                  />
                  <View style={{ paddingLeft: 60, paddingRight: 16, paddingBottom: 12, marginTop: -4 }}>
                    <Bar pct={r.pct} color={color} />
                  </View>
                </View>
              );
            })}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Budgets don’t move money. Each expense comes off its budget and off the account you paid from.</Text>
        </>
      )}
    </Screen>
  );
}
