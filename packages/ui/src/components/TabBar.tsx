import { Pressable, Text, View } from 'react-native';
import { colors, spacing, typeScale } from '../tokens';

export interface TabBarTab<K extends string> {
  key: K;
  label: string;
}

export interface TabBarProps<K extends string> {
  testID: string;
  tabs: readonly TabBarTab<K>[];
  activeKey: K;
  onSelect: (key: K) => void;
}

/** The bottom tab bar: Home, Activity, Wealth, Insights, Settings. */
export function TabBar<K extends string>({ testID, tabs, activeKey, onSelect }: TabBarProps<K>) {
  return (
    <View testID={testID} style={styles.bar}>
      {tabs.map((tab) => {
        const active = tab.key === activeKey;
        return (
          <Pressable
            key={tab.key}
            testID={`${testID}-${tab.key}`}
            accessibilityRole="tab"
            aria-selected={active}
            onPress={() => onSelect(tab.key)}
            style={styles.tab}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = {
  bar: { flexDirection: 'row' as const, borderTopWidth: 1, borderTopColor: colors.light.border, backgroundColor: colors.light.surface },
  tab: { flex: 1, alignItems: 'center' as const, paddingVertical: spacing.sm },
  label: { fontSize: typeScale.caption1.fontSize, color: colors.light.textSecondary },
  labelActive: { color: colors.light.accent, fontWeight: '600' as const },
};
