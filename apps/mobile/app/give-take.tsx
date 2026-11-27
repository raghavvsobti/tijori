import { Text, View } from 'react-native';
import { colors, spacing, typeScale } from '@tijori/ui';

/** IOUs with other people: who owes who, and partial settlements. The full flow (#11's
 *  wealth/iou logic already exists in @tijori/core) is a follow-up; this is the placeholder
 *  screen the app shell's navigation can already point to. */
export default function GiveTake() {
  return (
    <View style={styles.screen} testID="give-take.screen">
      <Text style={styles.title}>Give &amp; take</Text>
      <Text style={styles.body}>Track what you lent or borrowed with friends and family. Coming soon.</Text>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.md },
  title: { ...typeScale.title2, color: colors.light.textPrimary },
  body: { ...typeScale.body, color: colors.light.textSecondary },
};
