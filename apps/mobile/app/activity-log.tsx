import { FlatList, Text, View } from 'react-native';
import { colors, spacing, typeScale } from '@tijori/ui';
import type { LogEvent } from '@tijori/capture';
import { useAppState } from '../lib/app-state';

const SKIP_LABEL: Record<Extract<LogEvent, { type: 'skipped' }>['reason'], string> = {
  otp: 'OTP skipped',
  promo: 'Promo skipped',
  duplicate: 'Duplicate ignored',
  'tracking-off': 'Held back while tracking was off',
  'unknown-account': 'No matching account',
  unreadable: 'Could not be read',
};

function describe(e: LogEvent): string {
  switch (e.type) {
    case 'skipped':
      return SKIP_LABEL[e.reason];
    case 'captured':
      return 'Sent for review';
    case 'auto-saved':
      return 'Saved automatically by a rule';
    case 'refund-paired':
      return 'Matched to a refund';
    case 'cash-withdrawal':
      return 'Cash withdrawal recorded';
    case 'balance-check':
      return e.check.status === 'match' ? 'Balance matched the SMS' : 'Balance drifted from the SMS';
  }
}

/** Every message the pipeline has ever touched, in order, so a doubtful "why wasn't this
 *  captured?" has an answer without digging through logs. */
export default function ActivityLog() {
  const { events } = useAppState();

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={events}
      keyExtractor={(_, i) => String(i)}
      ListHeaderComponent={<Text style={styles.title}>Activity log</Text>}
      ListEmptyComponent={<Text style={styles.empty}>Nothing logged yet.</Text>}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={styles.rowText}>{describe(item)}</Text>
        </View>
      )}
    />
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background },
  content: { padding: spacing.lg, gap: spacing.xs },
  title: { ...typeScale.title2, color: colors.light.textPrimary, marginBottom: spacing.sm },
  empty: { ...typeScale.body, color: colors.light.textSecondary },
  row: { paddingVertical: spacing.xs },
  rowText: { ...typeScale.footnote, color: colors.light.textPrimary },
};
