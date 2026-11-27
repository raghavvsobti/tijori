import { Pressable, Text, View } from 'react-native';
import { colors, radii, spacing, typeScale } from '../tokens';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
}

export interface SegmentedControlProps<V extends string> {
  testID: string;
  options: readonly SegmentOption<V>[];
  value: V;
  onChange: (value: V) => void;
}

/** An iOS-style segmented control: Month / Year / All time, one tap switches the whole view. */
export function SegmentedControl<V extends string>({ testID, options, value, onChange }: SegmentedControlProps<V>) {
  return (
    <View testID={testID} style={styles.track}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            testID={`${testID}-${opt.value}`}
            accessibilityRole="button"
            aria-pressed={selected}
            onPress={() => {
              if (!selected) onChange(opt.value);
            }}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = {
  track: { flexDirection: 'row' as const, backgroundColor: colors.light.background, borderRadius: radii.md, padding: 2 },
  segment: { flex: 1, paddingVertical: spacing.xs, alignItems: 'center' as const, borderRadius: radii.sm },
  segmentSelected: { backgroundColor: colors.light.surface },
  label: { fontSize: typeScale.footnote.fontSize, color: colors.light.textSecondary },
  labelSelected: { color: colors.light.textPrimary, fontWeight: '600' as const },
};
