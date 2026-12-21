import { useCallback, useEffect, useState, useMemo } from 'react';
import { ScoreRing } from '../../components/score-ring';
import { SCORE_LOG_KEY, logScore, tijoriScore, weekChange, type ScoreLog } from '../../lib/score';
import { DayStrip } from '../../components/day-strip';
import { dayStrip } from '../../lib/streak';
import { HomeTips } from '../../components/home-tips';
import { TWINS_OK_KEY, doubleCharges } from '../../lib/double-charge';
import { fitFont } from '../../lib/fit-font';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/text';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { HeroSurface, heroInk } from '../../components/hero';
import { RollingText } from '../../components/fx';
import { Bars, Donut, LegendRow } from '../../components/charts';
import { FestiveBanner } from '../../components/festive';
import { HAS_WEATHER } from '../../components/weather';
import { sceneFor } from '../../lib/festive-art';
import { monthByCategory, weekSpend } from '../../lib/home-charts';
import { addDays, formatMoney, money } from '@tijori/core';
import { Bar, Card, CircleButton, Icon, Pill, Row, Screen, SectionHeader, IconTile, Segmented } from '../../components/ui';
import { BUDGETS_KEY, usePersisted, type Budget } from '../../lib/persisted';
import { budgetRows, budgetTotal, todayIso } from '../../lib/plans';
import { BILLS_KEY, shortDate, type Bill } from '../../lib/bills';
import { billsDueThisMonth, runway, safeToSpend, spentOn } from '../../lib/safe-spend';
import { swipeGuard } from '../../lib/swipe';
import { useUpcoming } from '../../lib/use-upcoming';
import { useNotificationLog } from '../../lib/notification-log';
import type { UpcomingTag } from '../../lib/upcoming';
import type { IconName, Tone } from '../../lib/theme';
import { useAppState } from '../../lib/app-state';
import { SplitHomeCard } from '../../components/split/home-card';
import { isLiveWeb } from '../../lib/cloud/where';
import { BYAAZ_KEY, totals as byaazTotals, type ByaazLoan } from '../../lib/byaaz';
import { useNetWorth } from '../../lib/use-networth';
import { formatSigned } from '../../lib/format';
import { CURRENCY_NAME, accountLabel, categoryName, entryMeta, longDate, spentThisMonth, whenLabel } from '../../lib/present';
import { barColor, categoryLook, tone, useTheme } from '../../lib/theme';

const TAG_ICON: Record<UpcomingTag, IconName> = { Bill: 'cash', SIP: 'insights', FD: 'bank', RD: 'bank', Card: 'bank', Insurance: 'insights', EMI: 'cash', Give: 'givetake', Take: 'givetake' };

const QUICK: { icon: IconName; tone: Tone; title: string; meta: string; href: Href; testID?: string; replace?: boolean }[] = [
  { icon: 'plus', tone: 'blue', title: 'Add expense', meta: 'Log something by hand', href: '/add-log' },
  { icon: 'tag', tone: 'pink', title: 'Can I afford it?', meta: 'Check a price before you buy', href: '/afford', testID: 'home.afford' },
  { icon: 'cash', tone: 'green', title: 'Cash wallet', meta: 'Withdrawals and cash spends', href: '/cash', testID: 'home.cash' },
  { icon: 'split', tone: 'teal', title: 'SplitMoney', meta: 'Split bills with friends', href: '/split', testID: 'home.split' },
  { icon: 'givetake', tone: 'orange', title: 'Give & Take', meta: 'Money you lent or owe', href: '/give-take', testID: 'home.give-take' },
  { icon: 'insights', tone: 'purple', title: 'Budgets', meta: 'Monthly limit per category', href: '/budgets', testID: 'home.budgets', replace: true },
];

export default function Home() {
  const router = useRouter();
  const { p, design, demo, hidden, setHidden } = useTheme();
  const { width } = useWindowDimensions();
  // The web app has no SMS: its entries come from the phones through Family sync.
  const liveWeb = isLiveWeb();
  const { netWorthByCurrency, cardOwedByCurrency, candidates, trackingOn, accounts, store, categories, settings, version } = useAppState();
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  void version;
  const [index, setIndex] = useState(0);
  const [catPick, setCatPick] = useState(-1);
  const inbox = useNotificationLog();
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
  const [byaazLoans] = usePersisted<ByaazLoan[]>(settings, BYAAZ_KEY, []);
  const byaaz = byaazTotals(byaazLoans, todayKey).filter((t) => t.loans > 0);
  const soon = useUpcoming(365);
  const [bills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  // The same shop taking the same amount twice within minutes, in the last two weeks.
  const [twinsOk, setTwinsOk] = usePersisted<string[]>(settings, TWINS_OK_KEY, []);
  const twins = useMemo(() => doubleCharges(entries, addDays(todayKey, -14), twinsOk), [entries, todayKey, twinsOk]);
  const safeCode = currencies[index] ?? currencies[0];
  const safeBudget = safeCode ? budgetTotal(budgetRows(budgets, entries, safeCode, now)) : null;
  const safe = safeCode && safeBudget?.limit ? safeToSpend(safeBudget.limit, safeBudget.spent, spentOn(entries, safeCode, todayKey), billsDueThisMonth(bills, safeCode, todayKey), todayKey) : null;
  const strip = safeCode ? dayStrip(entries, safeCode, todayKey, null) : null;
  const score = safeCode ? tijoriScore({ entries, budgets, currency: safeCode, balanceMinor: netWorthByCurrency[safeCode] ?? 0, today: todayKey }) : null;
  const [scoreLog, setScoreLog] = usePersisted<ScoreLog>(settings, SCORE_LOG_KEY, {});
  const scoreNow = score?.value ?? null;
  useEffect(() => {
    if (!safeCode) return;
    const next = logScore(scoreLog, safeCode, todayKey, scoreNow);
    if (next !== scoreLog) setScoreLog(next);
  }, [safeCode, todayKey, scoreNow, scoreLog, setScoreLog]);
  const scoreMove = safeCode ? weekChange(scoreLog, safeCode, todayKey, scoreNow) : null;
  // the weakest part that has something to do next
  const scoreTip = score?.parts.filter((x) => x.points !== null && x.tip).sort((x, y) => (x.points ?? 0) - (y.points ?? 0))[0]?.tip;
  const lasts = safeCode ? runway(netWorthByCurrency[safeCode] ?? 0, entries, safeCode, todayKey) : null;
  const cardWidth = Math.min(width, 760) - 32;
  const warn = tone(p, 'orange');
  const ink = heroInk(p);
  // Christmas has its weather behind every page, so it needs no card of its own.
  const scene = HAS_WEATHER && design === 'christmas' ? undefined : sceneFor(design);
  const chartCode = currencies[Math.min(index, currencies.length - 1)];
  const week = weekSpend(entries, chartCode ?? '', todayKey);
  const cats = monthByCategory(entries, chartCode ?? '', todayKey);
  const donutTotal = chartCode
    ? formatMoney(
        money(
          cats.reduce((a, c) => a + c.minor, 0),
          chartCode,
        ),
      )
    : '';
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  return (
    <Screen
      testID="home.screen"
      eyebrow={longDate(now)}
      title="Overview"
      actions={
        <>
          <View>
            <CircleButton testID="home.inbox" icon="bell" label={inbox.unread ? `Notifications, ${inbox.unread} new` : 'Notifications'} onPress={() => router.push('/inbox')} />
            {inbox.unread ? (
              <View
                pointerEvents="none"
                style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: p.neg, borderWidth: 2, borderColor: p.bg, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>{inbox.unread > 9 ? '9+' : inbox.unread}</Text>
              </View>
            ) : null}
          </View>
          <CircleButton testID="home.hide" icon={hidden ? 'eyeOff' : 'eye'} label={hidden ? 'Show amounts' : 'Hide amounts'} onPress={() => setHidden(!hidden)} />
          <CircleButton testID="home.add-log" icon="plus" label="Add log" onPress={() => router.push('/add-log')} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {liveWeb ? null : <Pill testID="home.tracking" label={trackingOn ? 'Tracking on' : 'Tracking paused'} dot={trackingOn ? p.on : warn.fg} onPress={() => router.replace('/settings')} />}
        <Pill testID="home.recap" label="Today's recap" dot={p.accent} onPress={() => router.push('/recap')} />
        {demo ? <Pill testID="home.demo" label="Demo mode" dot={tone(p, 'orange').fg} onPress={() => router.replace('/settings')} /> : null}
      </View>
      {twins.length > 0 ? (
        <Card testID="home.twins" style={{ padding: 14, gap: 10, borderWidth: 1, borderColor: p.neg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconTile name="refund" tint="red" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>Charged twice?</Text>
              <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
                {twins[0]!.entry.merchant} took {formatMoney({ ...twins[0]!.entry.money, minor: Math.abs(twins[0]!.entry.money.minor) })} twice within minutes{twins.length > 1 ? `, and ${twins.length - 1} more like it` : ''}.
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 18 }}>
            <Text testID="home.twins.open" onPress={() => router.push(`/entry?id=${twins[0]!.entry.id}`)} style={{ fontSize: 15, fontWeight: '700', color: p.link }}>
              Check it
            </Text>
            <Text testID="home.twins.ok" onPress={() => setTwinsOk([...twinsOk, ...twins.flatMap((t) => [t.entry.id, t.twin.id])].slice(-200))} style={{ fontSize: 15, color: p.sub }}>
              Both are right
            </Text>
          </View>
        </Card>
      ) : null}
      <HomeTips />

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
                <HeroSurface
                  key={code}
                  testID={`home.networth.${code}`}
                  width={cardWidth}
                  active={focused}
                  onPress={() => router.push({ pathname: '/balance', params: { currency: code, view } })}
                  style={{ paddingVertical: 16, paddingHorizontal: 18, gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: ink.sub }}>
                      {CURRENCY_NAME[code] ?? code} · {view === 'balance' ? 'Total balance' : 'Net worth'}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: ink.sub2 }}>{code}</Text>
                  </View>
                  <RollingText
                    testID={`home.${view}.${code}.value`}
                    text={formatMoney(money(view === 'balance' ? (netWorthByCurrency[code] ?? 0) : (byCurrency[code]?.total ?? 0), code))}
                    style={{ fontSize: p.modern ? 38 : 36, fontWeight: p.modern ? '800' : '700', letterSpacing: -0.6, color: ink.text, fontVariant: ['tabular-nums'] }}
                  />
                  <Text numberOfLines={1} style={{ fontSize: 13, color: ink.sub }}>
                    {view === 'balance'
                      ? `${held.length} account${held.length === 1 ? '' : 's'} · Net worth ${formatMoney(money(byCurrency[code]?.total ?? 0, code))}`
                      : (byCurrency[code]?.total ?? 0) !== (netWorthByCurrency[code] ?? 0)
                        ? `Balance ${formatMoney(money(netWorthByCurrency[code] ?? 0, code))} · Other ${formatMoney(money((byCurrency[code]?.total ?? 0) - (netWorthByCurrency[code] ?? 0), code))}`
                        : `${held.length} account${held.length === 1 ? '' : 's'} · ${held.map((a) => (a.kind === 'cash' ? 'Cash' : a.institution)).join(' · ')}`}
                  </Text>
                  {cardCount ? (
                    <Pressable testID={`home.cards.${code}`} onPress={() => router.push('/cards')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <Text style={{ fontSize: 13, color: ink.sub }}>Credit cards · {cardCount}</Text>
                      <Text testID={`home.cards.${code}.owed`} style={{ fontSize: 15, fontWeight: '600', color: (cardOwedByCurrency[code] ?? 0) > 0 ? ink.neg : ink.text }}>
                        {(cardOwedByCurrency[code] ?? 0) > 0 ? `Owed ${formatMoney(money(cardOwedByCurrency[code] ?? 0, code))}` : 'Nothing owed'}
                      </Text>
                    </Pressable>
                  ) : null}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <Text style={{ fontSize: 13, color: ink.sub }}>Spent this month</Text>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: ink.text }}>{formatMoney(money(spent[code] ?? 0, code))}</Text>
                  </View>
                  {budget.limit ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 13, color: ink.sub }}>In your budgets</Text>
                      <Text testID={`home.budgeted.${code}`} style={{ fontSize: 13, color: ink.sub }}>
                        {formatMoney(money(budget.spent, code))} of {formatMoney(money(budget.limit, code))}
                      </Text>
                    </View>
                  ) : null}
                  {budget.limit ? <Bar pct={budget.pct} track={p.modern ? ink.track : undefined} color={ink.bar || (budget.pct >= 100 ? p.neg : budget.pct >= 80 ? warn.fg : p.on)} /> : null}
                </HeroSurface>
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

      {scene ? <FestiveBanner testID="home.festive" scene={scene} width={cardWidth} active={focused} /> : null}

      {score && safeCode && score.value !== null ? (
        <Card testID="home.score" style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }} onPress={() => router.push('/score')}>
          <ScoreRing value={score.value} hidden={hidden} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Tijori Score · {safeCode}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text style={{ fontSize: 20, fontWeight: '800', letterSpacing: -0.3, color: p.text }}>{score.grade}</Text>
              {scoreMove ? (
                <Text testID="home.score.move" style={{ fontSize: 13, fontWeight: '700', color: scoreMove > 0 ? p.pos : p.neg }}>
                  {scoreMove > 0 ? `+${scoreMove}` : scoreMove} this week
                </Text>
              ) : null}
            </View>
            <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 17, color: p.sub }}>
              {scoreTip ?? 'Every part is at full marks.'}
            </Text>
          </View>
          <Icon name="chevron" size={16} color={p.chev} width={2.4} />
        </Card>
      ) : null}

      {safeCode && (safe || lasts) ? (
        <Card testID="home.safe" style={{ padding: 16, gap: 6 }} {...(safe ? { onPress: () => router.push({ pathname: '/calendar', params: { date: todayKey } }) } : {})}>
          {safe ? (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Safe to spend today</Text>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {safe.days} day{safe.days === 1 ? '' : 's'} left
                </Text>
              </View>
              <RollingText testID="home.safe.value" text={formatMoney(money(safe.todayMinor, safeCode))} style={{ fontSize: 30, fontWeight: '800', letterSpacing: -0.5, color: safe.todayMinor === 0 ? p.neg : p.text }} />
              <Bar pct={safe.perDayMinor ? Math.round((safe.spentTodayMinor / safe.perDayMinor) * 100) : 100} color={safe.todayMinor === 0 ? p.neg : p.on} />
              <Text style={{ fontSize: 13, color: p.sub }}>
                {safe.over ? 'This month’s budgets are used up.' : `${formatMoney(money(safe.perDayMinor, safeCode))} a day keeps you inside your budgets.`}
                {safe.spentTodayMinor ? ` Spent today ${formatMoney(money(safe.spentTodayMinor, safeCode))}.` : ''}
                {safe.billsMinor ? ` ${formatMoney(money(safe.billsMinor, safeCode))} kept aside for bills.` : ''}
              </Text>
            </>
          ) : null}
          {lasts ? (
            <Text testID="home.runway" style={{ fontSize: 13, fontWeight: '600', color: lasts.days < 30 ? p.neg : p.text }}>
              At your last 30 days’ pace, your balance lasts {lasts.days} days, till {shortDate(lasts.until)}
              {lasts.until.slice(0, 4) === todayKey.slice(0, 4) ? '' : ` ${lasts.until.slice(0, 4)}`}.
            </Text>
          ) : null}
        </Card>
      ) : null}

      {strip && safeCode ? <DayStrip strip={strip} currency={safeCode} hidden={hidden} onDay={(key) => router.push({ pathname: '/calendar', params: { date: key } })} /> : null}

      {byaaz.length ? (
        <Card testID="home.byaaz">
          {byaaz.map((t, i) => (
            <Row
              key={t.currency}
              icon="givetake"
              iconTone={t.overdue ? 'red' : 'green'}
              title="Byaaz to collect"
              meta={t.overdue ? `${t.overdue} overdue, ${t.loans} open` : `${t.loans} open, ${formatMoney(money(t.perMonth, t.currency))} interest a month`}
              {...(t.overdue ? { metaColor: p.neg } : {})}
              value={formatMoney(money(t.totalDue, t.currency))}
              chevron
              onPress={() => router.replace('/byaaz')}
              last={i === byaaz.length - 1}
            />
          ))}
        </Card>
      ) : null}

      {pending.length > 0 ? (
        <Pressable
          testID="home.pending"
          onPress={() => router.push('/prompt')}
          style={{ backgroundColor: p.card, borderRadius: p.modern ? p.radius : 16, borderWidth: p.modern ? 1 : 0, borderColor: p.line, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <View style={{ width: 32, height: 32, borderRadius: p.modern ? 10 : 8, backgroundColor: p.modern ? p.fill : warn.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="message" color={warn.fg} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
              {pending.length} detected expense{pending.length === 1 ? '' : 's'}
            </Text>
            <Text style={{ fontSize: 13, color: p.sub }}>Choose a category to save {pending.length === 1 ? 'it' : 'them'}</Text>
          </View>
          <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text testID="home.pending.count" style={{ color: p.onAccent, fontSize: 13, fontWeight: '600' }}>
              {pending.length}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {chartCode && week.values.some((v) => v > 0) ? (
        <>
          <SectionHeader title="This week" onSeeAll={() => router.push('/recap?period=week')} testID="home.week.all" />
          <Card style={{ padding: 16 }}>
            <Bars
              testID="home.week"
              values={week.values}
              labels={week.labels}
              tipLabels={week.names}
              width={cardWidth - 32}
              height={150}
              color={p.accent}
              colors={week.values.map((_, i) => (i === week.todayIndex ? p.accent : barColor(p)))}
              format={(n) => formatMoney(money(n, chartCode))}
            />
          </Card>
        </>
      ) : null}

      {chartCode && cats.length ? (
        <>
          <SectionHeader title="By category" onSeeAll={() => router.replace('/flow')} testID="home.cats.all" />
          <Card style={{ padding: 10, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Donut
              testID="home.cats"
              size={128}
              stroke={18}
              selected={catPick}
              onSelect={setCatPick}
              format={(n) => formatMoney(money(n, chartCode))}
              parts={cats.map((c) => ({ minor: c.minor, tone: c.rest ? 'gray' : categoryLook(c.categoryId, 'expense').tone, label: c.rest ? 'Everything else' : (categoryName(categories, c.categoryId) ?? 'Uncategorized') }))}
              center={
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, color: p.sub }}>This month</Text>
                  <Text numberOfLines={1} style={{ fontSize: fitFont(donutTotal, 15, 10), fontWeight: '700', color: p.text, maxWidth: 96 }}>
                    {donutTotal}
                  </Text>
                </View>
              }
            />
            <View style={{ flex: 1, gap: 6 }}>
              {cats.map((c, i) => (
                <LegendRow
                  key={c.categoryId ?? 'rest'}
                  compact
                  color={tone(p, c.rest ? 'gray' : categoryLook(c.categoryId, 'expense').tone).fg}
                  label={c.rest ? 'Everything else' : (categoryName(categories, c.categoryId) ?? 'Uncategorized')}
                  share={`${Math.round(
                    (c.minor /
                      Math.max(
                        1,
                        cats.reduce((a, x) => a + x.minor, 0),
                      )) *
                      100,
                  )}%`}
                  picked={catPick}
                  on={i}
                  onPick={setCatPick}
                />
              ))}
            </View>
          </Card>
        </>
      ) : null}

      <SectionHeader title="Recent" onSeeAll={() => router.replace('/activity')} testID="home.see-all" />
      <Card>
        {recent.length === 0 ? (
          <Row leading={<IconTile name="sms" tint="blue" />} title="Nothing yet" meta={liveWeb ? 'Entries from your phones show up here' : 'Bank SMS show up here as they arrive'} last />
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
      {soon.length > 0 ? (
        <Card>
          {soon.slice(0, 5).map((r, i, arr) => (
            <Row
              key={r.id}
              testID={`home.upcoming.${r.id}`}
              icon={TAG_ICON[r.tag]}
              iconTone={r.direction === 'in' ? 'green' : 'orange'}
              title={r.name}
              meta={`${r.overdue ? 'Overdue since' : r.tag} · ${r.on}${r.overdue ? '' : ` · ${r.meta}`}`}
              metaColor={r.overdue ? p.neg : p.sub}
              {...(r.amountMinor ? { value: formatMoney(money(r.direction === 'in' ? r.amountMinor : -r.amountMinor, r.currency), { signed: true }) } : {})}
              {...(r.href ? { onPress: () => router.push(r.href as Href) } : {})}
              last={i === arr.length - 1}
            />
          ))}
        </Card>
      ) : (
        <Text testID="home.upcoming.empty" style={{ marginHorizontal: 4, fontSize: 14, color: p.sub }}>
          Nothing due soon. Bills, card dues, SIPs and EMIs show here.
        </Text>
      )}

      <SplitHomeCard />

      <SectionHeader title="Quick actions" />
      {p.modern ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {QUICK.map((q) => (
            <Pressable
              key={q.title}
              testID={q.testID}
              accessibilityRole="button"
              onPress={() => (q.replace ? router.replace(q.href) : router.push(q.href))}
              style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, gap: 10, padding: 14, borderRadius: p.radius, backgroundColor: pressed ? p.fill : p.card, borderWidth: 1, borderColor: p.line })}
            >
              <Icon name={q.icon} size={22} color={p.text} width={1.9} />
              <View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>{q.title}</Text>
                <Text style={{ fontSize: 12, lineHeight: 16, color: p.sub }}>{q.meta}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <Card>
          {QUICK.map((q, i) => (
            <Row
              key={q.title}
              {...(q.testID ? { testID: q.testID } : {})}
              icon={q.icon}
              iconTone={q.tone}
              title={q.title}
              meta={q.meta}
              chevron
              onPress={() => (q.replace ? router.replace(q.href) : router.push(q.href))}
              last={i === QUICK.length - 1}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}
