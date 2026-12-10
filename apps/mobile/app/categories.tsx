import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CategoryKind, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { CATEGORY_RULES_KEY, isUserMade, keywordsOf, type CategoryKeywordRule } from '../lib/category-rules';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { categoryLook, tone, useTheme } from '../lib/theme';

type Scope = Extract<CategoryKind, 'expense' | 'income'>;

/** Every expense or income category: this month's total, its budget, and how many SMS keywords
 *  file into it. Tap one to edit it, or add a new one. */
export default function Categories() {
  const router = useRouter();
  const { p } = useTheme();
  const { categories, store, settings, version } = useAppState();
  void version;
  const [scope, setScope] = useState<Scope>('expense');
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [rules] = usePersisted<CategoryKeywordRule[]>(settings, CATEGORY_RULES_KEY, []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const list = categories.filter((c) => c.kind === scope);
  const month = todayIso().slice(0, 7);
  const entries = store.entries().filter((e) => e.kind === scope && e.occurredAt.startsWith(month));

  const metaFor = (categoryId: string): string => {
    const totals = new Map<CurrencyCode, number>();
    for (const e of entries) if (e.categoryId === categoryId) totals.set(e.money.currency, (totals.get(e.money.currency) ?? 0) + Math.abs(e.money.minor));
    const parts = [...totals].map(([c, minor]) => formatMoney(money(minor, c)));
    const spent = parts.length ? `${parts.join(' + ')} this month` : 'Nothing this month';
    const budget = budgets.filter((b) => b.categoryId === categoryId && b.limitMinor > 0).map((b) => `${formatMoney(money(b.limitMinor, b.currency))} budget`);
    const kw = keywordsOf(rules, categoryId).length;
    return [spent, ...budget, ...(kw ? [`${kw} keyword${kw === 1 ? '' : 's'}`] : [])].join(' · ');
  };

  const chip = (key: Scope, label: string) => {
    const on = scope === key;
    return (
      <Pressable key={key} testID={`categories.scope.${key}`} onPress={() => setScope(key)} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
      </Pressable>
    );
  };
  const add = () => router.push({ pathname: '/category', params: { kind: scope } });
  const badge = tone(p, 'blue');

  return (
    <SheetScreen testID="categories.screen" title="Categories" left={<NavLink testID="categories.back" label="Settings" onPress={close} />} right={<CircleButton testID="categories.add" icon="plus" label="New category" onPress={add} />}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 2 }}>
        {chip('expense', 'Expense')}
        {chip('income', 'Income')}
      </View>
      {list.length === 0 ? (
        <Card>
          <Empty title={`No ${scope} categories`} body="Add one to sort your entries and set a budget." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="categories.empty-add" label="New category" onPress={add} />
          </View>
        </Card>
      ) : (
        <Card>
          {list.map((c, i) => {
            const look = categoryLook(c.id, c.kind);
            return (
              <Row
                key={c.id}
                testID={`categories.row.${c.name}`}
                icon={look.icon}
                iconTone={look.tone}
                title={c.name}
                meta={metaFor(c.id)}
                trailing={
                  isUserMade(c.id) ? (
                    <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: badge.tint }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: badge.fg }}>NEW</Text>
                    </View>
                  ) : undefined
                }
                chevron
                onPress={() => router.push({ pathname: '/category', params: { id: c.id } })}
                last={i === list.length - 1}
              />
            );
          })}
        </Card>
      )}
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Add keywords to a category and Tijori suggests it for any SMS that mentions them.</Text>
    </SheetScreen>
  );
}
