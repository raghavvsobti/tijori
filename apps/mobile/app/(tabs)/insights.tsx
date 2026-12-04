import { ScrollView, Text, View } from 'react-native';
import { formatMoney } from '@tijori/core';
import { colors, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';
import { spendByCurrency } from '../../lib/spend';

/** Spend-by-category, one section per currency. Deeper breakdowns (month over month,
 *  budgets) are out of scope for #18 and land with the insights issue. */
export default function Insights() {
  const { store, categories, version } = useAppState();
  void version;
  const groups = spendByCurrency(store.entries());

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Spending by category</Text>
      {groups.length === 0 ? (
        <Text style={styles.empty}>Nothing categorized yet.</Text>
      ) : (
        groups.map((group) => (
          <View key={group.currency} style={styles.group}>
            <Text style={styles.currency}>{group.currency}</Text>
            {group.rows.map(({ categoryId, minor }) => (
              <View key={categoryId} style={styles.row}>
                <Text style={styles.rowLabel}>{categories.find((c) => c.id === categoryId)?.name ?? categoryId}</Text>
                <Text style={styles.rowAmount}>{formatMoney({ minor, currency: group.currency })}</Text>
              </View>
            ))}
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
  group: { gap: spacing.sm, marginBottom: spacing.md },
  currency: { ...typeScale.caption1, color: colors.light.textSecondary },
  empty: { ...typeScale.body, color: colors.light.textSecondary },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, backgroundColor: colors.light.surface, borderRadius: 12, padding: spacing.md },
  rowLabel: { ...typeScale.body, color: colors.light.textPrimary },
  rowAmount: { ...typeScale.body, color: colors.light.textSecondary },
};
