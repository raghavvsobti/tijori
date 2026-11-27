import { ScrollView, Text, View } from 'react-native';
import { balanceOf, formatMoney } from '@tijori/core';
import { colors, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';

export default function Wealth() {
  const { accounts, store, version } = useAppState();
  void version;
  const now = new Date().toISOString();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Accounts</Text>
      {accounts.map((a) => {
        const balance = balanceOf(a.id, a.currency, store.entries(), now);
        return (
          <View key={a.id} testID={`wealth.account.${a.id}`} style={styles.row}>
            <View>
              <Text style={styles.rowTitle}>{a.institution}</Text>
              <Text style={styles.rowSubtitle}>{a.kind === 'cash' ? 'Cash' : `•••• ${a.last4 ?? ''}`}</Text>
            </View>
            <Text testID={`wealth.account.${a.id}.balance`} style={styles.rowBalance}>
              {formatMoney(balance)}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background },
  content: { padding: spacing.lg, gap: spacing.sm },
  title: { ...typeScale.title2, color: colors.light.textPrimary, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.light.surface,
    borderRadius: 12,
    padding: spacing.md,
  },
  rowTitle: { ...typeScale.body, color: colors.light.textPrimary },
  rowSubtitle: { ...typeScale.footnote, color: colors.light.textSecondary },
  rowBalance: { ...typeScale.headline, color: colors.light.textPrimary },
};
