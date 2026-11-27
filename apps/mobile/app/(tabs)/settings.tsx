import { Pressable, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';

export default function Settings() {
  const router = useRouter();
  const { trackingOn, setTracking, catchup, catchupTotal } = useAppState();

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Track new SMS automatically</Text>
        <Switch testID="settings.tracking" value={trackingOn} onValueChange={setTracking} />
      </View>

      {catchup && catchup.length > 0 ? (
        <View style={styles.row}>
          <Text style={styles.rowLabel}>
            <Text testID="catchup.count">{catchupTotal}</Text> transactions came in while tracking was off
          </Text>
          <Pressable testID="catchup.review" onPress={() => router.push('/prompt')}>
            <Text style={styles.action}>Review</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable testID="settings.activity-log" onPress={() => router.push('/activity-log')} style={styles.row}>
        <Text style={styles.rowLabel}>Activity log</Text>
        <Text style={styles.action}>{'>'}</Text>
      </Pressable>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.sm },
  title: { ...typeScale.title2, color: colors.light.textPrimary, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.light.surface,
    borderRadius: 12,
    padding: spacing.md,
  },
  rowLabel: { ...typeScale.body, color: colors.light.textPrimary, flex: 1 },
  action: { ...typeScale.body, color: colors.light.accent, fontWeight: '600' as const },
};
