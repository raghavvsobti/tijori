import { Pressable, Text, View } from 'react-native';
import { colors, radii, spacing, typeScale } from '../tokens';

export interface ListRowProps {
  testID: string;
  title: string;
  subtitle?: string;
  trailing?: string;
  /** A category's color, shown as a small swatch leading the row. */
  categoryColor?: string;
  onPress?: () => void;
}

/** One row in a transaction, bill, or account list. The row itself is pressable only when
 *  `onPress` is given; a row with no handler (a read-only summary row) stays plain text. */
export function ListRow({ testID, title, subtitle, trailing, categoryColor, onPress }: ListRowProps) {
  const Container = onPress ? Pressable : View;
  return (
    <Container testID={testID} onPress={onPress} style={styles.row}>
      {categoryColor ? <View testID={`${testID}.swatch`} style={[styles.swatch, { backgroundColor: categoryColor }]} /> : null}
      <View style={styles.titles}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? (
          <Text testID={`${testID}.subtitle`} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? (
        <Text testID={`${testID}.trailing`} style={styles.trailing}>
          {trailing}
        </Text>
      ) : null}
    </Container>
  );
}

const styles = {
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  swatch: { width: 10, height: 10, borderRadius: radii.sm / 2 },
  titles: { flex: 1 },
  title: { fontSize: typeScale.body.fontSize, lineHeight: typeScale.body.lineHeight, color: colors.light.textPrimary },
  subtitle: { fontSize: typeScale.footnote.fontSize, lineHeight: typeScale.footnote.lineHeight, color: colors.light.textSecondary },
  trailing: { fontSize: typeScale.body.fontSize, color: colors.light.textPrimary },
};
