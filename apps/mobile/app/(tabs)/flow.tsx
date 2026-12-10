import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/text';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bars, Donut } from '../../components/charts';
import { Card, Empty, GroupLabel, Icon, NavLink, Row, Screen, Segmented } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { anchorLabel, daysIn, flowByCategory, flowSeries, flows, shiftAnchor, totalOf, type FlowKind, type FlowRange } from '../../lib/cashflow';
import { nowLocal } from '../../lib/clock';
import { formatSigned } from '../../lib/format';
import { categoryName, entryMeta } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

/** Income and spending on their own: by category, for a month, a year or all time, with charts. */
export default function Flow() {
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { store, categories, accounts, version } = useAppState();
  void version;
  const now = nowLocal();
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [kind, setKind] = useState<FlowKind>('expense');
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
  const inPeriod = flows(entries, { ...base, categoryId: null });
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
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen testID="flow.screen" title="Cash flow">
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
        <Text testID="flow.total" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>
          {fmt(total)}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {list.length} {list.length === 1 ? 'entry' : 'entries'}
          {avg ? ` · ${avg}` : ''}
        </Text>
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
                center={
                  <View style={{ alignItems: 'center' }}>
                    <Text style={{ fontSize: 13, color: p.sub }}>{kind === 'expense' ? 'Spent' : 'Earned'}</Text>
                    <Text style={{ fontSize: 18, fontWeight: '700', color: p.text }}>{fmt(total)}</Text>
                  </View>
                }
              />
            </View>
            {cats.map((x) => (
              <Pressable key={x.categoryId} onPress={() => setCategoryId(x.categoryId)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone(p, categoryLook(x.categoryId, kind).tone).fg }} />
                <Text style={{ flex: 1, fontSize: 15, color: p.text }}>{name(x.categoryId)}</Text>
                <Text style={{ fontSize: 13, color: p.sub, minWidth: 40, textAlign: 'right' }}>{total ? `${Math.round((x.minor / total) * 100)}%` : ''}</Text>
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.text, minWidth: 96, textAlign: 'right' }}>{fmt(x.minor)}</Text>
              </Pressable>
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
                title={e.merchant ?? categoryName(categories, e.categoryId) ?? e.kind}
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
