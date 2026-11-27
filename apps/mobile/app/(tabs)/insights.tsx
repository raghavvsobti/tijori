import { ScrollView, Text, View } from 'react-native';
import { formatMoney, isSpending, type CurrencyCode } from '@tijori/core';
import { colors, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';

/** Spend-by-category, one currency's worth at a time. Deeper breakdowns (month over month,
 *  budgets) are out of scope for #18 and land with the insights issue. */
export default function Insights() {
  const { store, categories, version } = useAppState();
  void version;
  const spend = new Map<string, number>();
  let currency: CurrencyCode | undefined;
  for (const e of store.entries().filter(isSpending)) {
    currency ??= e.money.currency;
    if (!e.categoryId) continue;
    spend.set(e.categoryId, (spend.get(e.categoryId) ?? 0) + Math.abs(e.money.minor));
  }
  const rows = [...spend.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Spending by category</Text>
      {rows.length === 0 || !currency ? (
        <Text style={styles.empty}>Nothing categorized yet.</Text>
      ) : (
        rows.map(([categoryId, minor]) => (
          <View key={categoryId} style={styles.row}>
            <Text style={styles.rowLabel}>{categories.find((c) => c.id === categoryId)?.name ?? categoryId}</Text>
            <Text style={styles.rowAmount}>{formatMoney({ minor, currency: currency! })}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background },
  content: { padding: spacing.lg, gap: spacing.sm },
  title: { ...typeScale.title2, color: colors.light.textPrimary, marginBottom: spacing.sm },
  empty: { ...typeScale.body, color: colors.light.textSecondary },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, backgroundColor: colors.light.surface, borderRadius: 12, padding: spacing.md },
  rowLabel: { ...typeScale.body, color: colors.light.textPrimary },
  rowAmount: { ...typeScale.body, color: colors.light.textSecondary },
};
