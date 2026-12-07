import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card } from './ui';
import { SORT_LABEL, summarize, viewRows, type HoldingRow, type RowFilter, type SortKey } from '../lib/portfolio';
import type { HoldingSource } from '../lib/investments';
import { useTheme } from '../lib/theme';

type Column = 'current' | 'returns' | 'day';
const COLUMN_LABEL: Record<Column, string> = { current: 'Current (Invested)', returns: 'Returns (%)', day: '1D returns (%)' };
const NEXT: Record<Column, Column> = { current: 'returns', returns: 'day', day: 'current' };
const SOURCE_LABEL: Record<HoldingSource, string> = { zerodha: 'Zerodha', groww: 'Groww', cas: 'CAS', manual: 'Added by me' };

const signed = (minor: number, c: CurrencyCode) => `${minor > 0 ? '+' : minor < 0 ? '−' : ''}${formatMoney(money(Math.abs(minor), c))}`;
const pctText = (x: number | null) => (x === null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}%`);

/** The Groww-style holdings view: a summary card, sort and filters, and rows whose right column
 *  switches between value, returns and today's change when you tap its heading. */
export function HoldingsView({ rows, currency, sub, onRow, testID }: { rows: HoldingRow[]; currency: CurrencyCode; sub: (r: HoldingRow) => string; onRow: (r: HoldingRow) => void; testID: string }) {
  const { p } = useTheme();
  const [column, setColumn] = useState<Column>('current');
  const [sort, setSort] = useState<SortKey>('current');
  const [reverse, setReverse] = useState(false);
  const [filter, setFilter] = useState<RowFilter>('all');
  const [sorting, setSorting] = useState(false);
  const fmt = (m: number) => formatMoney(money(m, currency));
  const s = summarize(rows);
  const shown = viewRows(rows, filter, sort, reverse);
  const sources = [...new Set(rows.map((r) => r.source))];
  const filters: { key: RowFilter; label: string }[] = [
    { key: 'all', label: `All ${rows.length}` },
    { key: 'gainers', label: 'Gainers' },
    { key: 'losers', label: 'Losers' },
    ...(sources.length > 1 ? sources.map((x) => ({ key: x as RowFilter, label: SOURCE_LABEL[x] })) : []),
  ];
  const color = (x: number | null) => (x === null || x === 0 ? p.sub : x > 0 ? p.pos : p.neg);

  return (
    <>
      <Card testID={`${testID}.summary`} style={{ padding: 16, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Current value</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>
            {fmt(s.current)}
          </Text>
        </View>
        <View style={{ height: 0.5, backgroundColor: p.sep }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 15, color: p.sub }}>Invested</Text>
          <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(s.invested)}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 15, color: p.sub }}>Total returns</Text>
          <Text testID={`${testID}.returns`} style={{ fontSize: 15, fontWeight: '600', color: color(s.returns) }}>
            {signed(s.returns, currency)} ({pctText(s.returnsPct)})
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 15, color: p.sub }}>1D returns</Text>
          <Text testID={`${testID}.day`} style={{ fontSize: 15, fontWeight: '600', color: color(rows.some((r) => r.day !== null) ? s.day : null) }}>
            {rows.some((r) => r.day !== null) ? `${signed(s.day, currency)} (${pctText(s.dayPct)})` : 'After the next price update'}
          </Text>
        </View>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
        <Pressable testID={`${testID}.sort`} onPress={() => setSorting(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: p.card }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: p.accent }}>
            ⇅ {SORT_LABEL[sort]}
            {reverse ? ' ↑' : ''}
          </Text>
        </Pressable>
        {filters.map((f) => {
          const on = filter === f.key;
          return (
            <Pressable key={f.key} testID={`${testID}.filter.${f.key}`} onPress={() => setFilter(on && f.key !== 'all' ? 'all' : f.key)} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : p.text }}>{f.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Card>
        <Pressable testID={`${testID}.column`} onPress={() => setColumn(NEXT[column])} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
          <Text style={{ fontSize: 13, color: p.sub }}>{shown.length === rows.length ? `${rows.length} holdings` : `${shown.length} of ${rows.length}`}</Text>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.accent }}>{COLUMN_LABEL[column]} ⇄</Text>
        </Pressable>
        {shown.length === 0 ? <Text style={{ padding: 16, fontSize: 15, color: p.sub }}>Nothing here for this filter.</Text> : null}
        {shown.map((r, i) => (
          <Pressable
            key={r.id}
            testID={`${testID}.row.${r.code || r.id}`}
            onPress={() => onRow(r)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? p.fill : 'transparent', borderBottomWidth: i === shown.length - 1 ? 0 : 0.5, borderBottomColor: p.sep })}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: p.text }}>
                {r.name}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                {sub(r)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              {column === 'current' ? (
                <>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(r.current)}</Text>
                  <Text style={{ fontSize: 12, color: p.sub }}>({fmt(r.invested)})</Text>
                </>
              ) : column === 'returns' ? (
                <>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: color(r.returns) }}>{signed(r.returns, currency)}</Text>
                  <Text style={{ fontSize: 12, color: color(r.returns) }}>{pctText(r.returnsPct)}</Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: color(r.day) }}>{r.day === null ? '–' : signed(r.day, currency)}</Text>
                  <Text style={{ fontSize: 12, color: color(r.dayPct) }}>{pctText(r.dayPct)}</Text>
                </>
              )}
            </View>
          </Pressable>
        ))}
      </Card>

      <Modal visible={sorting} transparent animationType="fade" onRequestClose={() => setSorting(false)}>
        <Pressable onPress={() => setSorting(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: p.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 32, gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text, marginBottom: 4 }}>Sort by</Text>
            <Card>
              {(Object.keys(SORT_LABEL) as SortKey[]).map((k, i, all) => {
                const on = sort === k;
                return (
                  <Pressable
                    key={k}
                    testID={`${testID}.sort.${k}`}
                    onPress={() => {
                      if (on) setReverse(!reverse);
                      else {
                        setSort(k);
                        setReverse(false);
                      }
                      setSorting(false);
                    }}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: i === all.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
                  >
                    <Text style={{ fontSize: 16, color: on ? p.accent : p.text, fontWeight: on ? '600' : '400' }}>{SORT_LABEL[k]}</Text>
                    <Text style={{ fontSize: 15, color: p.accent }}>{on ? (reverse ? (k === 'name' ? 'Z to A' : 'Low to high') : k === 'name' ? 'A to Z' : 'High to low') : ''}</Text>
                  </Pressable>
                );
              })}
            </Card>
            <Text style={{ fontSize: 13, color: p.sub, marginHorizontal: 4 }}>Tap the chosen one again to flip the order.</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
