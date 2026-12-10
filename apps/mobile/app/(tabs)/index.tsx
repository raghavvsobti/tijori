import { useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Bar, Card, CircleButton, Icon, Pill, Row, Screen, SectionHeader, IconTile, Segmented } from '../../components/ui';
import { BUDGETS_KEY, PEOPLE_KEY, usePersisted, type Budget, type Person } from '../../lib/persisted';
import { budgetRows, budgetTotal, todayIso, upcoming } from '../../lib/plans';
import { swipeGuard } from '../../lib/swipe';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, upcomingInvestments, type Deposit, type Sip, type Stock } from '../../lib/investments';
import { outstanding } from '@tijori/core';
import { useAppState } from '../../lib/app-state';
import { useNetWorth } from '../../lib/use-networth';
import { formatSigned } from '../../lib/format';
import { CURRENCY_NAME, accountLabel, categoryName, entryMeta, longDate, spentThisMonth, whenLabel } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

export default function Home() {
  const router = useRouter();
  const { p, setAppearance } = useTheme();
  const { width } = useWindowDimensions();
  const { netWorthByCurrency, cardOwedByCurrency, candidates, trackingOn, accounts, store, categories, settings, version } = useAppState();
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  void version;
  const [index, setIndex] = useState(0);
  const [view, setView] = usePersisted<'networth' | 'balance'>(settings, 'homeView', 'networth');
  const now = new Date();
  const pending = trackingOn ? candidates : [];
  const { currencies, byCurrency } = useNetWorth();
  const entries = store.entries();
  const spent = spentThisMonth(entries, now);
  const recent = entries
    .filter((e) => e.kind !== 'opening')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 4);
  const todayKey = todayIso(now);
  const soon = upcoming(people, todayKey);
  const soonInvest = upcomingInvestments(deposits, sips, todayKey);
  const cardWidth = Math.min(width, 520) - 32;
  const warn = tone(p, 'orange');

  return (
    <Screen
      testID="home.screen"
      eyebrow={longDate(now)}
      title="Overview"
      actions={
        <>
          <CircleButton icon={p.dark ? 'sun' : 'moon'} label={p.dark ? 'Switch to light mode' : 'Switch to dark mode'} onPress={() => setAppearance(p.dark ? 'light' : 'dark')} />
          <CircleButton testID="home.add-log" icon="plus" label="Add log" onPress={() => router.push('/add-log')} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pill testID="home.tracking" label={trackingOn ? 'Tracking on' : 'Tracking paused'} dot={trackingOn ? p.on : warn.fg} onPress={() => router.replace('/settings')} />
        <Pill testID="home.recap" label="Today's recap" dot={p.accent} onPress={() => router.push('/recap')} />
      </View>

      {currencies.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Segmented<'networth' | 'balance'>
            testID="home.view"
            options={[
              { key: 'networth', label: 'Net worth' },
              { key: 'balance', label: 'Total balance' },
            ]}
            value={view}
            onChange={setView}
          />
          <ScrollView
            horizontal
            pagingEnabled
            snapToInterval={cardWidth + 10}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            onTouchStart={() => (swipeGuard.inside = true)}
            onTouchEnd={() => (swipeGuard.inside = false)}
            onTouchCancel={() => (swipeGuard.inside = false)}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / (cardWidth + 10)))}
            contentContainerStyle={{ gap: 10 }}
          >
            {currencies.map((code) => {
              const held = accounts.filter((a) => a.currency === code && a.kind !== 'card');
              const cardCount = accounts.filter((a) => a.currency === code && a.kind === 'card').length;
              const budget = budgetTotal(budgetRows(budgets, entries, code, now));
              return (
                <Pressable
                  key={code}
                  testID={`home.networth.${code}`}
                  onPress={() => router.push({ pathname: '/balance', params: { currency: code, view } })}
                  style={{ width: cardWidth, backgroundColor: p.card, borderRadius: 20, paddingVertical: 16, paddingHorizontal: 18, gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
                      {CURRENCY_NAME[code] ?? code} · {view === 'balance' ? 'Total balance' : 'Net worth'}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub2 }}>{code}</Text>
                  </View>
                  <Text testID={`home.${view}.${code}.value`} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 36, fontWeight: '700', letterSpacing: -0.6, color: p.text, fontVariant: ['tabular-nums'] }}>
                    {formatMoney(money(view === 'balance' ? (netWorthByCurrency[code] ?? 0) : (byCurrency[code]?.total ?? 0), code))}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                    {view === 'balance'
                      ? `${held.length} account${held.length === 1 ? '' : 's'} · Net worth ${formatMoney(money(byCurrency[code]?.total ?? 0, code))}`
                      : (byCurrency[code]?.total ?? 0) !== (netWorthByCurrency[code] ?? 0)
                        ? `Balance ${formatMoney(money(netWorthByCurrency[code] ?? 0, code))} · Other ${formatMoney(money((byCurrency[code]?.total ?? 0) - (netWorthByCurrency[code] ?? 0), code))}`
                        : `${held.length} account${held.length === 1 ? '' : 's'} · ${held.map((a) => (a.kind === 'cash' ? 'Cash' : a.institution)).join(' · ')}`}
                  </Text>
                  {cardCount ? (
                    <Pressable testID={`home.cards.${code}`} onPress={() => router.push('/cards')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <Text style={{ fontSize: 13, color: p.sub }}>Credit cards · {cardCount}</Text>
                      <Text testID={`home.cards.${code}.owed`} style={{ fontSize: 15, fontWeight: '600', color: (cardOwedByCurrency[code] ?? 0) > 0 ? p.neg : p.text }}>
                        {(cardOwedByCurrency[code] ?? 0) > 0 ? `Owed ${formatMoney(money(cardOwedByCurrency[code] ?? 0, code))}` : 'Nothing owed'}
                      </Text>
                    </Pressable>
                  ) : null}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <Text style={{ fontSize: 13, color: p.sub }}>Spent this month</Text>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
                      {formatMoney(money(spent[code] ?? 0, code))}
                      {budget.limit ? <Text style={{ fontSize: 13, fontWeight: '400', color: p.sub }}> of {formatMoney(money(budget.limit, code))}</Text> : null}
                    </Text>
                  </View>
                  {budget.limit ? <Bar pct={budget.pct} color={budget.pct >= 100 ? p.neg : budget.pct >= 80 ? warn.fg : p.on} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          {currencies.length > 1 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              {currencies.map((c, j) => (
                <View key={c} style={{ width: j === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: j === index ? p.text : p.chev }} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {pending.length > 0 ? (
        <Pressable testID="home.pending" onPress={() => router.push('/prompt')} style={{ backgroundColor: p.card, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: warn.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="message" color={warn.fg} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
              {pending.length} detected expense{pending.length === 1 ? '' : 's'}
            </Text>
            <Text style={{ fontSize: 13, color: p.sub }}>Choose a category to save {pending.length === 1 ? 'it' : 'them'}</Text>
          </View>
          <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: '#0A66D6', alignItems: 'center', justifyContent: 'center' }}>
            <Text testID="home.pending.count" style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
              {pending.length}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <SectionHeader title="Recent" onSeeAll={() => router.replace('/activity')} testID="home.see-all" />
      <Card>
        {recent.length === 0 ? (
          <Row leading={<IconTile name="sms" tint="blue" />} title="Nothing yet" meta="Bank SMS show up here as they arrive" last />
        ) : (
          recent.map((e, i) => {
            const look = categoryLook(e.categoryId, e.kind);
            const acc = accounts.find((a) => a.id === e.accountId);
            return (
              <Row
                key={e.id}
                icon={look.icon}
                iconTone={look.tone}
                title={e.merchant ?? categoryName(categories, e.categoryId) ?? accountLabel(acc)}
                meta={`${entryMeta(e, categories).split(' · ')[0]} · ${whenLabel(e.occurredAt, now)}`}
                value={formatSigned(e.money)}
                valueColor={e.money.minor > 0 ? p.pos : p.text}
                last={i === recent.length - 1}
              />
            );
          })
        )}
      </Card>

      <SectionHeader testID="home.upcoming.all" title="Upcoming" onSeeAll={() => router.push('/upcoming?all=1')} />
      {soon.length + soonInvest.length > 0 ? (
        <>
          <Card>
            {soonInvest.map((u, i) => (
              <Row
                key={u.id}
                icon={u.kind === 'deposit' ? 'bank' : 'insights'}
                iconTone={u.kind === 'deposit' ? 'blue' : 'green'}
                title={u.title}
                meta={u.meta}
                chevron
                onPress={() => router.push(u.kind === 'deposit' ? '/deposits' : '/sips')}
                last={i === soonInvest.length - 1 && soon.length === 0}
              />
            ))}
            {soon.map((x, i) => (
              <Row
                key={x.id}
                icon="givetake"
                iconTone={x.direction === 'give' ? 'green' : 'orange'}
                title={x.direction === 'give' ? `${x.name} pays you back` : `Pay ${x.name} back`}
                meta={`${x.dueOn! < todayKey ? 'Overdue since' : 'Due'} ${x.dueOn}`}
                metaColor={x.dueOn! < todayKey ? p.neg : p.sub}
                value={formatMoney(outstanding(x))}
                onPress={() => router.push('/give-take')}
                last={i === soon.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Quick actions" />
      <Card>
        <Row icon="plus" iconTone="blue" title="Add expense" meta="Log something by hand" chevron onPress={() => router.push('/add-log')} />
        <Row testID="home.cash" icon="cash" iconTone="green" title="Cash wallet" meta="Withdrawals and cash spends" chevron onPress={() => router.push('/cash')} />
        <Row testID="home.give-take" icon="givetake" iconTone="orange" title="Give & Take" meta="Money you lent or owe" chevron onPress={() => router.push('/give-take')} />
        <Row testID="home.budgets" icon="insights" iconTone="purple" title="Budgets" meta="Monthly limit per category" chevron onPress={() => router.replace('/budgets')} last />
      </Card>
    </Screen>
  );
}
