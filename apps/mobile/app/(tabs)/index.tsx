import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { useAppState } from '../../lib/app-state';

const QUICK_ACTIONS = [
  { id: 'add-log', label: 'Add expense', href: '/add-log' },
  { id: 'cash', label: 'Cash', href: '/cash' },
  { id: 'give-take', label: 'Give & take', href: '/give-take' },
] as const;

export default function Home() {
  const router = useRouter();
  const { netWorthByCurrency, candidates, trackingOn } = useAppState();
  const pending = trackingOn ? candidates : [];
  const currencies = Object.keys(netWorthByCurrency) as CurrencyCode[];

  return (
    <ScrollView testID="home.screen" style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Net worth</Text>
      <View style={styles.tileRow}>
        {currencies.map((code) => (
          <View key={code} testID={`home.networth.${code}`} style={styles.tile}>
            <Text style={styles.tileCurrency}>{code}</Text>
            <Text style={styles.tileAmount}>{formatMoney(money(netWorthByCurrency[code] ?? 0, code))}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        {QUICK_ACTIONS.map((a) => (
          <Pressable key={a.id} testID={`home.${a.id}`} onPress={() => router.push(a.href)} style={styles.action}>
            <Text style={styles.actionLabel}>{a.label}</Text>
          </Pressable>
        ))}
      </View>

      {pending.length > 0 ? (
        <Pressable
          testID="home.pending"
          onPress={() => router.push('/prompt')}
          style={styles.pendingBanner}
        >
          <Text style={styles.pendingText}>
            {pending.length} transaction{pending.length === 1 ? '' : 's'} need{pending.length === 1 ? 's' : ''} a category
          </Text>
          <Text testID="home.pending.count" style={styles.pendingCount}>
            {pending.length}
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  title: { ...typeScale.title2, color: colors.light.textPrimary },
  tileRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  tile: { backgroundColor: colors.light.surface, borderRadius: radii.md, padding: spacing.md, minWidth: 100, gap: spacing.xs },
  tileCurrency: { ...typeScale.caption1, color: colors.light.textSecondary },
  tileAmount: { ...typeScale.headline, color: colors.light.textPrimary },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  action: { backgroundColor: colors.light.surface, borderRadius: radii.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  actionLabel: { ...typeScale.callout, color: colors.light.accent, fontWeight: '600' as const },
  pendingBanner: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.light.surface,
    borderRadius: radii.md,
    borderLeftWidth: 4,
    borderLeftColor: colors.light.warning,
    padding: spacing.md,
  },
  pendingText: { ...typeScale.body, color: colors.light.textPrimary, flex: 1 },
  pendingCount: { ...typeScale.headline, color: colors.light.warning },
};
