import { Text, View } from 'react-native';
import { colors, spacing, typeScale } from '@tijori/ui';
import { formatMoney, balanceOf } from '@tijori/core';
import { useAppState } from '../lib/app-state';

/** The cash wallet: its running balance, adjustable by withdrawal or manual spend. ATM withdrawal
 *  from an SMS already lands here via the pipeline's transfer handling; manual top-ups and the
 *  rest of this screen's editing are a follow-up. */
export default function Cash() {
  const { accounts, store } = useAppState();
  const cash = accounts.find((a) => a.kind === 'cash');
  const balance = cash ? balanceOf(cash.id, cash.currency, store.entries(), new Date().toISOString()) : null;

  return (
    <View style={styles.screen} testID="cash.screen">
      <Text style={styles.title}>Cash</Text>
      <Text style={styles.balance}>{balance ? formatMoney(balance) : '—'}</Text>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.md },
  title: { ...typeScale.title2, color: colors.light.textPrimary },
  balance: { ...typeScale.largeTitle, color: colors.light.textPrimary },
};
