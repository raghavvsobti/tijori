import { RollingText } from '../../components/fx';
import { budgetIdeas, budgetPace } from '../../lib/trends';
import { HeroCard, heroInk } from '../../components/hero';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, CircleButton, Empty, GroupLabel, IconTile, PrimaryButton, Row, Screen, Segmented, SettingRow } from '../../components/ui';
import { Donut, LegendRow } from '../../components/charts';
import { useAppState } from '../../lib/app-state';
import { BUDGETS_KEY, usePersisted, type Budget } from '../../lib/persisted';
import { budgetRows, budgetTotal, daysLeftInMonth, unbudgetedRows } from '../../lib/plans';
import { localDate, monthName } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

/** Settings key: categories left out of the Budgets totals. */
export const BUDGETS_OFF_KEY = 'budgetsOffCategories';

/** Budgets tab. A budget is a monthly amount for one category and currency. It never moves money:
 *  each expense in that category comes off the budget and off the account it was paid from. */
export default function Budgets() {
  const router = useRouter();
  const { p } = useTheme();
  const ink = heroInk(p);
  const { accounts, categories, store, settings, netWorthByCurrency, version } = useAppState();
  void version;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [cur, setCur] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const [budgets, setBudgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  // Categories left out of the totals, like Rent, so the rest shows. Kept between visits.
  const [off, setOff] = usePersisted<string[]>(settings, BUDGETS_OFF_KEY, []);
  const [picking, setPicking] = useState(false);
  const rows = budgetRows(budgets, store.entries(), cur);
  const counted = rows.filter((r) => !off.includes(r.categoryId));
  const total = budgetTotal(counted);
  const now = new Date();
  // Every category spent in this month shows here, budget or not: a new one appears the moment it is used.
  const loose = unbudgetedRows(budgets, store.entries(), cur, now);
  const looseTotal = loose.filter((r) => !off.includes(r.categoryId)).reduce((s, r) => s + r.spent, 0);
  const leftOut = [...rows, ...loose].filter((r) => off.includes(r.categoryId));
  // Ideas for categories already listed under No limit yet would show twice.
  const ideas = budgetIdeas(store.entries(), budgets, cur, localDate(now)).filter((it) => !loose.some((r) => r.categoryId === it.categoryId));
  const takeIdea = (categoryId: string, limitMinor: number) => setBudgets([...budgets.filter((b) => !(b.categoryId === categoryId && b.currency === cur)), { categoryId, currency: cur, limitMinor }]);
  const left = daysLeftInMonth(now);
  const fmt = (minor: number) => formatMoney(money(minor, cur));
  const bare = (minor: number) => fmt(minor).replace(cur, '').trim();
  const addNew = () => router.push('/budget');
  const [view, setView] = useState<'list' | 'chart'>('list');
  const [pick, setPick] = useState(-1);
  // A new currency or view has other slices, so let go of the old pick.
  useEffect(() => setPick(-1), [cur]);
  const spentRows = counted.filter((r) => r.spent > 0);
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? (id === 'uncategorized' ? 'No category' : id);

  return (
    <Screen
      testID="budgets.screen"
      title="Budgets"
      actions={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <CircleButton testID="budgets.filter" icon="filter" label="What to count" onPress={() => setPicking((v) => !v)} />
          <CircleButton testID="budgets.add" icon="plus" label="New budget" onPress={addNew} />
        </View>
      }
    >
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={cur} onChange={setCur} /> : null}

      {picking ? (
        <>
          <GroupLabel>What to count in the total</GroupLabel>
          {rows.length + loose.length ? (
            <Card testID="budgets.filter.list">
              {[...rows, ...loose].map((r, i, all) => (
                <SettingRow
                  key={r.categoryId}
                  testID={`budgets.filter.${r.categoryId}`}
                  icon={categoryLook(r.categoryId).icon}
                  iconTone={categoryLook(r.categoryId).tone}
                  label={nameOf(r.categoryId)}
                  hint={`${fmt(r.spent)} spent`}
                  switchValue={!off.includes(r.categoryId)}
                  onSwitch={(v) => setOff(v ? off.filter((x) => x !== r.categoryId) : [...new Set([...off, r.categoryId])])}
                  last={i === all.length - 1}
                />
              ))}
            </Card>
          ) : (
            <Card>
              <Empty title="Nothing spent yet" body="Categories show here once you spend in them." />
            </Card>
          )}
          <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Turn off a category, like Rent, to see the total without it. Its own budget still shows in the list.</Text>
        </>
      ) : null}

      {rows.length === 0 ? (
        <Card>
          <Empty title={`No ${cur} budgets yet`} body="Set a monthly amount for fuel, groceries, or anything you name." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="budgets.empty-add" label="New budget" onPress={addNew} />
          </View>
        </Card>
      ) : (
        <>
          <HeroCard style={{ padding: 18, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: ink.sub }}>
                {monthName(now)} · {cur}
              </Text>
              <Text style={{ fontSize: 13, color: ink.sub }}>
                {left} day{left === 1 ? '' : 's'} left
              </Text>
            </View>
            <RollingText
              testID="budgets.left"
              text={fmt(Math.abs(total.limit - total.spent))}
              style={{
                fontSize: 30,
                fontWeight: '700',
                letterSpacing: -0.5,
                color: total.spent > total.limit ? ink.neg : ink.text,
              }}
            />
            <Text style={{ fontSize: 15, color: ink.sub, marginTop: -4 }}>{total.spent > total.limit ? 'over budget' : `left of ${fmt(total.limit)}`}</Text>
            <Bar pct={total.pct} track={p.modern ? ink.track : undefined} color={ink.bar || (total.pct >= 100 ? p.neg : total.pct >= 80 ? tone(p, 'orange').fg : p.on)} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
              <Text style={{ fontSize: 13, color: ink.sub }}>Total spent</Text>
              <Text testID="budgets.spent" style={{ fontSize: 13, fontWeight: '600', color: ink.text }}>
                {fmt(total.spent)}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ fontSize: 13, color: ink.sub }}>Balance now</Text>
              <Text testID="budgets.balance" style={{ fontSize: 13, fontWeight: '600', color: ink.text }}>
                {fmt(netWorthByCurrency[cur] ?? 0)}
              </Text>
            </View>
            {leftOut.length ? (
              <Pressable testID="budgets.leftout" onPress={() => setPicking(true)}>
                <Text style={{ fontSize: 13, color: ink.sub }}>
                  Not counting {leftOut.map((r) => nameOf(r.categoryId)).join(', ')} ({fmt(leftOut.reduce((t, r) => t + r.spent, 0))})
                </Text>
              </Pressable>
            ) : null}
            {looseTotal > 0 ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 13, color: ink.sub }}>Spent with no limit</Text>
                <Text testID="budgets.loose-total" style={{ fontSize: 13, fontWeight: '600', color: ink.text }}>
                  {fmt(looseTotal)}
                </Text>
              </View>
            ) : null}
          </HeroCard>

          <Segmented<'list' | 'chart'>
            options={[
              { key: 'list', label: 'List' },
              { key: 'chart', label: 'Chart' },
            ]}
            value={view}
            onChange={setView}
          />

          {view === 'chart' ? (
            <Card testID="budgets.chart" style={{ padding: 16, gap: 14 }}>
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                <Donut
                  testID="budgets.donut"
                  format={fmt}
                  parts={spentRows.map((r) => ({
                    minor: r.spent,
                    tone: categoryLook(r.categoryId).tone,
                    label: nameOf(r.categoryId),
                    ...(r.limit ? { detail: `${Math.round((r.spent / r.limit) * 100)}% of budget` } : {}),
                  }))}
                  size={188}
                  stroke={24}
                  selected={pick}
                  onSelect={setPick}
                  center={
                    <View style={{ alignItems: 'center' }}>
                      <Text style={{ fontSize: 13, color: p.sub }}>Spent</Text>
                      <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{fmt(total.spent)}</Text>
                    </View>
                  }
                />
              </View>
              {spentRows.length === 0 ? <Text style={{ textAlign: 'center', fontSize: 15, color: p.sub }}>Nothing spent on your budgets this month.</Text> : null}
              {spentRows
                .slice()
                .sort((a, b) => b.spent - a.spent)
                .map((r) => (
                  <LegendRow
                    key={r.categoryId}
                    testID={`budgets.slice.${nameOf(r.categoryId)}`}
                    color={tone(p, categoryLook(r.categoryId).tone).fg}
                    label={nameOf(r.categoryId)}
                    share={total.spent ? `${Math.round((r.spent / total.spent) * 100)}%` : ''}
                    value={fmt(r.spent)}
                    valueColor={r.status === 'over' ? p.neg : p.text}
                    picked={pick}
                    on={spentRows.indexOf(r)}
                    onPick={setPick}
                  />
                ))}
            </Card>
          ) : (
            <Card>
              {rows.map((r, i) => {
                const look = categoryLook(r.categoryId);
                const over = r.status === 'over';
                const color = over ? p.neg : r.status === 'warn' ? tone(p, 'orange').fg : tone(p, look.tone).fg;
                const name = categories.find((c) => c.id === r.categoryId)?.name ?? r.categoryId;
                const pace = budgetPace(r.spent, r.limit, now.getDate(), now.getDate() + left);
                return (
                  <View
                    key={r.categoryId}
                    style={{
                      borderBottomWidth: i === rows.length - 1 ? 0 : 0.5,
                      borderBottomColor: p.sep,
                    }}
                  >
                    <Row
                      testID={`budgets.row.${name}`}
                      leading={<IconTile name={look.icon} tint={look.tone} />}
                      title={name}
                      meta={`${bare(r.spent)} of ${bare(r.limit)} spent`}
                      value={over ? `${fmt(r.spent - r.limit)} over` : `${fmt(r.limit - r.spent)} left`}
                      valueColor={over ? p.neg : p.text}
                      chevron
                      onPress={() =>
                        router.push({
                          pathname: '/budget',
                          params: { category: r.categoryId, currency: cur },
                        })
                      }
                      last
                    />
                    <View
                      style={{
                        paddingLeft: 60,
                        paddingRight: 16,
                        paddingBottom: 12,
                        marginTop: -4,
                      }}
                    >
                      <Bar pct={r.pct} color={color} />
                      {pace.crossDay ? (
                        <Text testID={`budgets.pace.${name}`} style={{ marginTop: 6, fontSize: 12, fontWeight: '600', color: tone(p, 'orange').fg }}>
                          At this pace it runs out on {pace.crossDay} {monthName(now).slice(0, 3)}. Month end: about {fmt(pace.endMinor)}.
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          )}
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Budgets don’t move money. Each expense comes off its budget and off the account you paid from.</Text>
        </>
      )}
      {loose.length > 0 ? (
        <View style={{ gap: 6 }}>
          <GroupLabel>{`No limit yet · ${monthName(now)}`}</GroupLabel>
          <Card testID="budgets.loose">
            {loose.map((r, i) => {
              const look = categoryLook(r.categoryId);
              const name = nameOf(r.categoryId);
              const real = r.categoryId !== 'uncategorized';
              return (
                <Row
                  key={r.categoryId}
                  testID={`budgets.loose.${name}`}
                  leading={<IconTile name={look.icon} tint={look.tone} />}
                  title={name}
                  meta={`${fmt(r.spent)} spent`}
                  value={real ? 'Set limit' : 'Pick categories'}
                  valueColor={p.link}
                  chevron
                  onPress={() => (real ? router.push({ pathname: '/budget', params: { category: r.categoryId, currency: cur, fresh: '1' } }) : router.push('/activity'))}
                  last={i === loose.length - 1}
                />
              );
            })}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Every category you spend in shows here, a new one too. Set a limit to track it against a monthly amount.</Text>
        </View>
      ) : null}
      {ideas.length > 0 ? (
        <View style={{ gap: 6 }}>
          <GroupLabel>Suggested from your spending</GroupLabel>
          <Card testID="budgets.ideas">
            {ideas.map((it, i) => {
              const look = categoryLook(it.categoryId);
              return (
                <View key={it.categoryId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: i === ideas.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                  <IconTile name={look.icon} tint={look.tone} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{nameOf(it.categoryId)}</Text>
                    <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                      About {fmt(it.usualMinor)} a month
                    </Text>
                  </View>
                  <Pressable
                    testID={`budgets.idea.${it.categoryId}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Set a ${fmt(it.limitMinor)} budget for ${nameOf(it.categoryId)}`}
                    onPress={() => takeIdea(it.categoryId, it.limitMinor)}
                    style={{ paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: p.fill, justifyContent: 'center' }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: p.link }}>Set {bare(it.limitMinor)}</Text>
                  </Pressable>
                </View>
              );
            })}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>One tap sets the budget. Tap it later to change the amount.</Text>
        </View>
      ) : null}
    </Screen>
  );
}
