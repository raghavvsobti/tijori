import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, Empty, GroupLabel, Icon, NavLink, Row, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { categoryName, whenLabel } from '../lib/present';
import { todayIso } from '../lib/plans';
import { changePct, recapOf, shiftAnchor, spanLabel, spanOf, type RecapPeriod } from '../lib/recap';
import { categoryLook, useTheme } from '../lib/theme';
import { useUpcoming } from '../lib/use-upcoming';

const PERIODS: { key: RecapPeriod; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];
const BEFORE: Record<RecapPeriod, string> = { day: 'the day before', week: 'the week before', month: 'last month' };

/** Daily, weekly and monthly recap: what you spent, what came in, where it went, and what is due next. */
export default function RecapScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, categories, version } = useAppState();
  void version;
  const params = useLocalSearchParams<{ period?: string; at?: string }>();
  const today = todayIso();
  const [period, setPeriod] = useState<RecapPeriod>(params.period === 'week' || params.period === 'month' ? params.period : 'day');
  const [anchor, setAnchor] = useState(params.at && /^\d{4}-\d{2}-\d{2}$/.test(params.at) && params.at <= today ? params.at : today);
  const upcoming = useUpcoming(30);
  const r = recapOf(store.entries(), period, anchor, upcoming, today);
  const latest = spanOf(period, today).from === r.span.from;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const fm = (minor: number, c: string) => formatMoney(money(minor, c as CurrencyCode));
  const now = new Date();

  return (
    <SheetScreen testID="recap.screen" title="Recap" left={<NavLink testID="recap.close" label="Close" onPress={close} />}>
      <Segmented<RecapPeriod>
        testID="recap.period"
        options={PERIODS}
        value={period}
        onChange={(k) => {
          setPeriod(k);
          setAnchor(today);
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Pressable testID="recap.prev" accessibilityLabel="Earlier" hitSlop={10} onPress={() => setAnchor(shiftAnchor(period, anchor, -1))}>
          <Icon name="back" size={22} color={p.link} />
        </Pressable>
        <Text testID="recap.label" style={{ fontSize: 17, fontWeight: '600', color: p.text }}>
          {spanLabel(period, r.span, today)}
        </Text>
        <Pressable testID="recap.next" accessibilityLabel="Later" hitSlop={10} disabled={latest} onPress={() => setAnchor(shiftAnchor(period, anchor, 1))}>
          <Icon name="chevron" size={22} color={latest ? p.chev : p.accent} />
        </Pressable>
      </View>

      {r.currencies.length === 0 ? (
        <Card>
          <Empty testID="recap.empty" title="No spending" body="Nothing was spent in this period." />
        </Card>
      ) : (
        r.currencies.map((c) => {
          const pct = changePct(c.spentMinor, c.prevSpentMinor);
          return (
            <View key={c.currency} style={{ gap: 6 }}>
              <Card testID={`recap.card.${c.currency}`} style={{ padding: 16, gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Spent · {c.currency}</Text>
                <Text testID={`recap.spent.${c.currency}`} style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>
                  {fm(c.spentMinor, c.currency)}
                </Text>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {c.count === 0 ? 'Nothing spent' : `${c.count} payment${c.count === 1 ? '' : 's'}`}
                  {pct === null || c.count === 0 ? '' : ` · ${pct === 0 ? 'same as' : `${Math.abs(pct)}% ${pct > 0 ? 'more than' : 'less than'}`} ${BEFORE[period]}`}
                </Text>
                {c.inMinor ? <Text style={{ fontSize: 15, fontWeight: '600', color: p.pos, marginTop: 4 }}>Money in {fm(c.inMinor, c.currency)}</Text> : null}
              </Card>
              {c.topCategories.length ? (
                <>
                  <GroupLabel>Where it went</GroupLabel>
                  <Card>
                    {c.topCategories.map((t, i) => {
                      const look = categoryLook(t.categoryId, 'expense');
                      const share = c.spentMinor ? Math.round((t.minor / c.spentMinor) * 100) : 0;
                      return (
                        <Row
                          key={t.categoryId ?? 'none'}
                          icon={look.icon}
                          iconTone={look.tone}
                          title={categoryName(categories, t.categoryId) ?? 'Uncategorized'}
                          meta={`${share}%`}
                          value={fm(t.minor, c.currency)}
                          last={i === c.topCategories.length - 1 && !c.biggest}
                        />
                      );
                    })}
                    {c.biggest ? (
                      <Row
                        icon="tag"
                        iconTone="orange"
                        title={`Biggest: ${c.biggest.merchant ?? categoryName(categories, c.biggest.categoryId) ?? 'Payment'}`}
                        meta={whenLabel(c.biggest.occurredAt, now)}
                        value={fm(Math.abs(c.biggest.money.minor), c.currency)}
                        chevron
                        onPress={() => router.push({ pathname: '/entry', params: { id: c.biggest!.id } })}
                        last
                      />
                    ) : null}
                  </Card>
                </>
              ) : null}
            </View>
          );
        })
      )}

      <GroupLabel>{`Coming up · next ${r.comingDays} days`}</GroupLabel>
      <Card testID="recap.coming">
        {r.coming.length === 0 ? (
          <Row icon="check" iconTone="green" title="Nothing due" last />
        ) : (
          r.coming
            .slice(0, 8)
            .map((u, i, list) => (
              <Row
                key={u.id}
                icon={u.direction === 'in' ? 'bank' : 'bills'}
                iconTone={u.overdue ? 'red' : u.direction === 'in' ? 'green' : 'orange'}
                title={u.name}
                meta={`${u.overdue ? 'Overdue' : u.on === today ? 'Today' : u.on} · ${u.tag}`}
                value={u.amountMinor ? fm(u.direction === 'in' ? u.amountMinor : -u.amountMinor, u.currency) : 'Varies'}
                {...(u.direction === 'in' ? { valueColor: p.pos } : {})}
                {...(u.href ? { chevron: true, onPress: () => router.push(u.href as Href) } : {})}
                last={i === list.length - 1}
              />
            ))
        )}
      </Card>
      {r.coming.length > 8 ? <NavLink testID="recap.coming.all" label={`See all ${r.coming.length}`} onPress={() => router.push('/upcoming')} /> : null}
    </SheetScreen>
  );
}
