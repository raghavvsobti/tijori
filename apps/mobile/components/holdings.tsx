import { useCloseOnLock } from '../lib/use-close-on-lock';
import { useWide } from '../lib/web-frame';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from './text';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, Icon } from './ui';
import { SORT_LABEL, summarize, viewRows, type HoldingRow, type RowFilter, type SortKey } from '../lib/portfolio';
import type { HoldingSource } from '../lib/investments';
import { useTheme } from '../lib/theme';

type Column = 'returns' | 'current' | 'day';
const COLUMN_LABEL: Record<Column, string> = { returns: 'Returns (%)', current: 'Current (Invested)', day: '1D returns (%)' };
const NEXT: Record<Column, Column> = { returns: 'current', current: 'day', day: 'returns' };
const SOURCE_LABEL: Record<HoldingSource, string> = { zerodha: 'Zerodha', groww: 'Groww', cas: 'CAS', manual: 'Added by me' };

const pctText = (x: number | null) => (x === null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}%`);

/** Holdings the way Groww shows them: one summary card (value, 1D, total returns, invested) with an
 *  eye to hide amounts, then a plain list whose right column switches between returns, value and
 *  today's move. Sort and filters sit behind one button. */
export function HoldingsView({ rows, currency, sub, onRow, testID, title = 'Holdings' }: { rows: HoldingRow[]; currency: CurrencyCode; sub: (r: HoldingRow) => string; onRow: (r: HoldingRow) => void; testID: string; title?: string }) {
  const { p, hidden, setHidden } = useTheme();
  const [column, setColumn] = useState<Column>('returns');
  const [sort, setSort] = useState<SortKey>('current');
  const [reverse, setReverse] = useState(false);
  const [filter, setFilter] = useState<RowFilter>('all');
  const wide = useWide();
  const [sheet, setSheet] = useState(false);
  useCloseOnLock(sheet, () => setSheet(false));
  const fmt = (m: number) => (hidden ? '••••' : formatMoney(money(m, currency)));
  const signed = (m: number) => (hidden ? '••••' : `${m > 0 ? '+' : m < 0 ? '−' : ''}${formatMoney(money(Math.abs(m), currency))}`);
  const s = summarize(rows);
  const shown = viewRows(rows, filter, sort, reverse);
  const sources = [...new Set(rows.map((r) => r.source))];
  const filters: { key: RowFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'gainers', label: 'Gainers' },
    { key: 'losers', label: 'Losers' },
    ...(sources.length > 1 ? sources.map((x) => ({ key: x as RowFilter, label: SOURCE_LABEL[x] })) : []),
  ];
  const color = (x: number | null) => (x === null || x === 0 ? p.sub : x > 0 ? p.pos : p.neg);
  const hasDay = rows.some((r) => r.day !== null);
  const line = (label: string, value: string, c: string, id?: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
      <Text style={{ fontSize: 16, color: p.sub }}>{label}</Text>
      <Text testID={id} style={{ fontSize: 16, fontWeight: '600', color: c, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  );
  const busy = filter !== 'all' || sort !== 'current' || reverse;

  return (
    <>
      <Card testID={`${testID}.summary`} style={{ padding: 18, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', letterSpacing: 1.6, color: p.sub }}>
              {title.toUpperCase()} ({rows.length})
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>
              {fmt(s.current)}
            </Text>
          </View>
          <Pressable testID={`${testID}.hide`} onPress={() => setHidden(!hidden)} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: p.sep, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={hidden ? 'eyeOff' : 'eye'} size={20} color={p.text} />
          </Pressable>
        </View>
        <View style={{ borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: p.sep, marginVertical: 8 }} />
        {line('1D returns', hasDay ? `${signed(s.day)} (${pctText(s.dayPct)})` : 'After the next price update', hasDay ? color(s.day) : p.sub, `${testID}.day`)}
        {line('Total returns', `${signed(s.returns)} (${pctText(s.returnsPct)})`, color(s.returns), `${testID}.returns`)}
        {line('Invested', fmt(s.invested), p.text)}
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, paddingTop: 4 }}>
        <Pressable testID={`${testID}.sort`} onPress={() => setSheet(true)} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="filter" size={22} color={busy ? p.accent : p.text} />
          {busy ? <Text style={{ fontSize: 14, fontWeight: '600', color: p.link }}>{filter !== 'all' ? filters.find((f) => f.key === filter)?.label : SORT_LABEL[sort]}</Text> : null}
        </Pressable>
        <Pressable testID={`${testID}.column`} onPress={() => setColumn(NEXT[column])} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 15, color: p.text }}>‹ ›</Text>
          <Text style={{ fontSize: 16, fontWeight: '600', color: p.text, textDecorationLine: 'underline', textDecorationStyle: 'dotted' }}>{COLUMN_LABEL[column]}</Text>
        </Pressable>
      </View>

      <View>
        {shown.length === 0 ? <Text style={{ padding: 16, fontSize: 15, color: p.sub }}>Nothing here for this filter.</Text> : null}
        {shown.map((r, i) => (
          <Pressable
            key={r.id}
            testID={`${testID}.row.${r.code || r.id}`}
            onPress={() => onRow(r)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              paddingHorizontal: 6,
              paddingVertical: 16,
              opacity: pressed ? 0.6 : 1,
              borderBottomWidth: i === shown.length - 1 ? 0 : 0.5,
              borderBottomColor: p.sep,
            })}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
              <Text numberOfLines={2} style={{ fontSize: 17, lineHeight: 23, color: p.text }}>
                {r.name}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {(r.tags ?? []).map((t) => (
                  <View key={t} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: p.fill }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{t}</Text>
                  </View>
                ))}
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: p.sub }}>
                  {sub(r)}
                </Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              {column === 'current' ? (
                <>
                  <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{fmt(r.current)}</Text>
                  <Text style={{ fontSize: 14, color: p.sub }}>({fmt(r.invested)})</Text>
                </>
              ) : column === 'returns' ? (
                <>
                  <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{signed(r.returns)}</Text>
                  <Text style={{ fontSize: 14, color: color(r.returns) }}>({pctText(r.returnsPct)})</Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{r.day === null ? '–' : signed(r.day)}</Text>
                  <Text style={{ fontSize: 14, color: color(r.dayPct) }}>({pctText(r.dayPct)})</Text>
                </>
              )}
            </View>
          </Pressable>
        ))}
      </View>

      <Modal visible={sheet} transparent animationType="fade" onRequestClose={() => setSheet(false)}>
        <Pressable onPress={() => setSheet(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: wide ? 'center' : 'flex-end', alignItems: wide ? 'center' : 'stretch' }}>
          <Pressable
            onPress={() => {}}
            style={
              wide ? { width: 520, maxWidth: '92%', backgroundColor: p.bg, borderRadius: 22, padding: 20, gap: 10 } : { backgroundColor: p.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 34, gap: 10 }
            }
          >
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>Filter</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {filters.map((f) => {
                const on = filter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    testID={`${testID}.filter.${f.key}`}
                    onPress={() => setFilter(f.key)}
                    style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: on ? p.accent : p.sep, backgroundColor: on ? p.accent : 'transparent' }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : p.text }}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text, marginTop: 6 }}>Sort by</Text>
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
                    }}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: i === all.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
                  >
                    <Text style={{ fontSize: 16, color: on ? p.accent : p.text, fontWeight: on ? '600' : '400' }}>{SORT_LABEL[k]}</Text>
                    <Text style={{ fontSize: 15, color: p.link }}>{on ? (reverse ? (k === 'name' ? 'Z to A' : 'Low to high') : k === 'name' ? 'A to Z' : 'High to low') : ''}</Text>
                  </Pressable>
                );
              })}
            </Card>
            <Pressable testID={`${testID}.apply`} onPress={() => setSheet(false)} style={{ height: 50, borderRadius: 14, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: '#fff' }}>Show {viewRows(rows, filter, sort, reverse).length} holdings</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
