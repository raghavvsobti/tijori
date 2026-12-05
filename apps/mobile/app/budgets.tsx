import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, Empty, Icon, IconTile, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { budgetRows, budgetTotal, daysLeftInMonth } from '../lib/plans';
import { monthName } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';

/** Monthly limit per category, one currency at a time. Edit sets the limits. */
export default function Budgets() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, categories, store, settings, version } = useAppState();
  void version;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [cur, setCur] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const [budgets, setBudgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const rows = budgetRows(budgets, store.entries(), cur);
  const total = budgetTotal(rows);
  const now = new Date();
  const left = daysLeftInMonth(now);
  const fmt = (minor: number) => formatMoney(money(minor, cur));
  const spendCats = categories.filter((c) => c.kind === 'expense');

  const startEdit = () => {
    const d: Record<string, string> = {};
    for (const b of budgets) if (b.currency === cur) d[b.categoryId] = (b.limitMinor / 100).toString();
    setDrafts(d);
    setEditing(true);
  };
  const saveEdit = () => {
    const others = budgets.filter((b) => b.currency !== cur);
    const mine: Budget[] = Object.entries(drafts)
      .map(([categoryId, text]) => ({ categoryId, currency: cur, limitMinor: tryParseAmount(text, cur)?.minor ?? 0 }))
      .filter((b) => b.limitMinor > 0);
    setBudgets([...others, ...mine]);
    setEditing(false);
  };

  return (
    <SheetScreen
      testID="budgets.screen"
      title="Budgets"
      left={<NavLink label={editing ? 'Cancel' : 'Close'} onPress={editing ? () => setEditing(false) : close} />}
      right={<NavLink testID="budgets.edit" label={editing ? 'Done' : 'Edit'} bold={editing} onPress={editing ? saveEdit : startEdit} />}
    >
      {currencies.length > 1 && !editing ? (
        <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={cur} onChange={setCur} />
      ) : null}

      {editing ? (
        <>
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Monthly limit in {cur}. Leave empty for no budget.</Text>
          <Card>
            {spendCats.map((c, i) => {
              const look = categoryLook(c.id);
              return (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 50, borderBottomWidth: i === spendCats.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                  <IconTile name={look.icon} tint={look.tone} size={30} />
                  <Text style={{ flex: 1, fontSize: 15, color: p.text }}>{c.name}</Text>
                  <TextInput
                    testID={`budgets.limit.${c.id}`}
                    value={drafts[c.id] ?? ''}
                    onChangeText={(t) => setDrafts((d) => ({ ...d, [c.id]: t }))}
                    placeholder="No limit"
                    placeholderTextColor={p.chev}
                    keyboardType="decimal-pad"
                    style={{ ...noOutline, width: 120, textAlign: 'right', fontSize: 15, color: p.text, paddingVertical: 8 }}
                  />
                </View>
              );
            })}
          </Card>
        </>
      ) : rows.length === 0 ? (
        <Card>
          <Empty title={`No ${cur} budgets yet`} body="Tap Edit to set a monthly limit for any category." />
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
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>{fmt(Math.max(0, total.limit - total.spent))}</Text>
              <Text style={{ fontSize: 15, color: p.sub }}>left of {fmt(total.limit)}</Text>
            </View>
            <Bar pct={total.pct} color={total.pct >= 100 ? p.neg : total.pct >= 80 ? tone(p, 'orange').fg : p.on} />
          </Card>
          <Card>
            {rows.map((r, i) => {
              const look = categoryLook(r.categoryId);
              const over = r.status === 'over';
              const color = over ? p.neg : r.status === 'warn' ? tone(p, 'orange').fg : tone(p, look.tone).fg;
              return (
                <View key={r.categoryId} testID={`budgets.row.${r.categoryId}`} style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8, borderBottomWidth: i === rows.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <IconTile name={look.icon} tint={look.tone} />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '500', color: p.text }}>{categories.find((c) => c.id === r.categoryId)?.name ?? r.categoryId}</Text>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 15, fontWeight: over ? '600' : '400', color: over ? p.neg : p.text }}>{over ? `Over by ${fmt(r.spent - r.limit)}` : `${fmt(r.limit - r.spent)} left`}</Text>
                      <Text style={{ fontSize: 12, color: p.sub }}>
                        {fmt(r.spent)} of {fmt(r.limit)} · {r.pct}%
                      </Text>
                    </View>
                  </View>
                  <Bar pct={r.pct} color={color} />
                </View>
              );
            })}
          </Card>
        </>
      )}
      {!editing ? (
        <Pressable onPress={startEdit} style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
          <Icon name="plus" size={16} color={p.accent} />
          <Text style={{ fontSize: 15, color: p.accent }}>Set budgets</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
