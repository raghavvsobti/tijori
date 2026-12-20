import { RollingText } from '../../components/fx';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/text';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bars, Donut, LegendRow } from '../../components/charts';
import { Card, CircleButton, Empty, GroupLabel, Icon, NavLink, Row, Screen, Segmented, SettingRow } from '../../components/ui';
import { usePersisted } from '../../lib/persisted';
import { useAppState } from '../../lib/app-state';
import { anchorLabel, daysIn, flowByCategory, flowSeries, flows, shiftAnchor, totalOf, type FlowKind, type FlowRange } from '../../lib/cashflow';
import { nowLocal } from '../../lib/clock';
import { formatSigned } from '../../lib/format';
import { categoryName, entryMeta, entryTitle } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

/** Settings key: categories left out of the Cash flow totals. */
export const FLOW_OFF_KEY = 'flowOffCategories';

/** Income and spending on their own: by category, for a month, a year or all time, with charts. */
export default function Flow() {
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { store, categories, accounts, version, settings } = useAppState();
  // Categories left out of the totals, like Rent, so the rest of the spending shows. Kept between visits.
  const [off, setOff] = usePersisted<string[]>(settings, FLOW_OFF_KEY, []);
  const [picking, setPicking] = useState(false);
  void version;
  const now = nowLocal();
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [kind, setKind] = useState<FlowKind>('expense');
  const [pick, setPick] = useState(-1);
  // A new currency or view has other slices, so let go of the old pick.
  useEffect(() => setPick(-1), [kind]);
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const [range, setRange] = useState<FlowRange>('month');
  const [month, setMonth] = useState(now.slice(0, 7));
  const [year, setYear] = useState(now.slice(0, 4));
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const c = cur && currencies.includes(cur) ? cur : (currencies[0] ?? 'INR');
  const anchor = range === 'month' ? month : range === 'year' ? year : '';
  const entries = store.entries();
  const base = { kind, currency: c, range, anchor };
  const everything = flows(entries, { ...base, categoryId: null });
  const allCats = flowByCategory(everything);
  const inPeriod = everything.filter((e) => !off.includes(e.categoryId ?? 'uncategorized'));
  const leftOut = allCats.filter((x) => off.includes(x.categoryId));
  const list = categoryId ? inPeriod.filter((e) => e.categoryId === categoryId) : inPeriod;
  const total = totalOf(list);
  const series = flowSeries(list, range, anchor);
  const cats = flowByCategory(inPeriod);
  const fmt = (m: number) => formatMoney(money(m, c));
  const color = kind === 'expense' ? tone(p, 'red').fg : tone(p, 'green').fg;
  const chartW = Math.min(width, 520) - 64;
  const thisMonth = now.slice(0, 7);
  const days = range === 'month' ? (month === thisMonth ? Number(now.slice(8, 10)) : daysIn(month)) : 0;
  const months = range === 'year' ? (year === now.slice(0, 4) ? Number(now.slice(5, 7)) : 12) : 0;
  const avg = range === 'month' && days ? `${fmt(Math.round(total / days))} a day` : range === 'year' && months ? `${fmt(Math.round(total / months))} a month` : '';
  const move = (by: number) => (range === 'month' ? setMonth(shiftAnchor('month', month, by)) : setYear(shiftAnchor('year', year, by)));
  const atEnd = range === 'month' ? month >= thisMonth : year >= now.slice(0, 4);
  const name = (id: string) => (id === 'uncategorized' ? 'No category' : (categoryName(categories, id) ?? id));
  const shown = showAll ? list : list.slice(0, 40);

  const chip = (label: string, on: boolean, onPress: () => void, id: string) => (
    <Pressable key={id} testID={`flow.cat.${id}`} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen testID="flow.screen" title="Cash flow" actions={<CircleButton testID="flow.filter" icon="filter" label="What to count" onPress={() => setPicking((v) => !v)} />}>
      <Segmented<FlowKind>
        testID="flow.kind"
        options={[
          { key: 'expense', label: 'Expense' },
          { key: 'income', label: 'Income' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setCategoryId(null);
        }}
      />
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((x) => ({ key: x, label: x }))} value={c} onChange={setCur} /> : null}
      <Segmented<FlowRange>
        testID="flow.range"
        options={[
          { key: 'month', label: 'Month' },
          { key: 'year', label: 'Year' },
          { key: 'all', label: 'All' },
        ]}
        value={range}
        onChange={setRange}
      />
      {range !== 'all' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
          <Pressable testID="flow.prev" onPress={() => move(-1)} hitSlop={12} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="back" size={18} color={p.link} />
          </Pressable>
          <Text testID="flow.period" style={{ fontSize: 17, fontWeight: '600', color: p.text }}>
            {anchorLabel(range, anchor)}
          </Text>
          <Pressable testID="flow.next" onPress={() => !atEnd && move(1)} hitSlop={12} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', opacity: atEnd ? 0.35 : 1 }}>
            <Icon name="chevron" size={18} color={p.link} />
          </Pressable>
        </View>
      ) : null}

      {picking ? (
        <>
          <GroupLabel>What to count</GroupLabel>
          {allCats.length ? (
            <Card testID="flow.filter.list">
              {allCats.map((x, i) => (
                <SettingRow
                  key={x.categoryId}
                  testID={`flow.filter.${x.categoryId}`}
                  icon={categoryLook(x.categoryId, kind).icon}
                  iconTone={categoryLook(x.categoryId, kind).tone}
                  label={name(x.categoryId)}
                  hint={fmt(x.minor)}
                  switchValue={!off.includes(x.categoryId)}
                  onSwitch={(v) => {
                    setOff(v ? off.filter((y) => y !== x.categoryId) : [...new Set([...off, x.categoryId])]);
                    if (!v && categoryId === x.categoryId) setCategoryId(null);
                  }}
                  last={i === allCats.length - 1}
                />
              ))}
            </Card>
          ) : (
            <Card>
              <Empty title="Nothing here yet" body="Pick another period." />
            </Card>
          )}
          <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Turn off a category, like Rent, to see what the rest adds up to. Stays off until you turn it on.</Text>
        </>
      ) : null}

      {cats.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
          {chip('All', categoryId === null, () => setCategoryId(null), 'all')}
          {cats.map((x) => chip(name(x.categoryId), categoryId === x.categoryId, () => setCategoryId(categoryId === x.categoryId ? null : x.categoryId), x.categoryId))}
        </ScrollView>
      ) : null}

      <Card style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
          {kind === 'expense' ? 'Spent' : 'Earned'}
          {categoryId ? ` · ${name(categoryId)}` : ''} · {anchorLabel(range, anchor)}
        </Text>
        <RollingText testID="flow.total" text={fmt(total)} style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.5, color: p.text }} />
        <Text style={{ fontSize: 13, color: p.sub }}>
          {list.length} {list.length === 1 ? 'entry' : 'entries'}
          {avg ? ` · ${avg}` : ''}
        </Text>
        {leftOut.length && !categoryId ? (
          <Pressable testID="flow.leftout" onPress={() => setPicking(true)}>
            <Text style={{ fontSize: 13, color: p.link }}>
              Not counting {leftOut.map((x) => name(x.categoryId)).join(', ')} ({fmt(leftOut.reduce((t, x) => t + x.minor, 0))})
            </Text>
          </Pressable>
        ) : null}
        {series.length ? (
          <View style={{ marginTop: 10 }}>
            <Bars
              testID="flow.bars"
              values={series.map((s) => s.minor)}
              labels={series.map((s) => (range === 'year' ? s.label.slice(0, 1) : s.label))}
              tipLabels={series.map((s) => (range === 'month' ? `Day ${s.label}` : s.label))}
              width={chartW}
              color={color}
              every={range === 'month' ? 5 : 1}
              format={fmt}
            />
          </View>
        ) : null}
      </Card>

      {!categoryId && cats.length > 0 ? (
        <>
          <GroupLabel>By category</GroupLabel>
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Donut
                testID="flow.donut"
                format={fmt}
                parts={cats.map((x) => ({ minor: x.minor, tone: categoryLook(x.categoryId, kind).tone, label: categoryName(categories, x.categoryId) ?? 'Uncategorized' }))}
                size={180}
                stroke={24}
                selected={pick}
                onSelect={setPick}
                center={
                  <View style={{ alignItems: 'center' }}>
                    <Text style={{ fontSize: 13, color: p.sub }}>{kind === 'expense' ? 'Spent' : 'Earned'}</Text>
                    <Text style={{ fontSize: 18, fontWeight: '700', color: p.text }}>{fmt(total)}</Text>
                  </View>
                }
              />
            </View>
            {cats.map((x, i) => (
              <LegendRow
                key={x.categoryId}
                color={tone(p, categoryLook(x.categoryId, kind).tone).fg}
                label={name(x.categoryId)}
                share={total ? `${Math.round((x.minor / total) * 100)}%` : ''}
                value={fmt(x.minor)}
                picked={pick}
                on={i}
                onPick={setPick}
                onOpen={() => setCategoryId(x.categoryId)}
              />
            ))}
          </Card>
        </>
      ) : null}

      <GroupLabel>Entries</GroupLabel>
      {list.length === 0 ? (
        <Card>
          <Empty title={kind === 'expense' ? 'No spending here' : 'No income here'} body="Pick another period or category." />
        </Card>
      ) : (
        <Card>
          {shown.map((e, i) => {
            const look = categoryLook(e.categoryId, e.kind);
            return (
              <Row
                key={e.id}
                icon={look.icon}
                iconTone={look.tone}
                title={entryTitle(e, categories)}
                meta={`${e.occurredAt.slice(0, 10)} · ${entryMeta(e, categories)}`}
                value={formatSigned(e.money)}
                valueColor={e.money.minor > 0 ? p.pos : p.text}
                last={i === shown.length - 1}
              />
            );
          })}
        </Card>
      )}
      {list.length > shown.length ? <NavLink label={`Show all ${list.length}`} onPress={() => setShowAll(true)} /> : null}
    </Screen>
  );
}
