import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { colors, spacing, typeScale, ListRow } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';
import { formatSigned } from '../../lib/format';

/** Swipe-to-delete is native-only (Playwright can't simulate the gesture), so on web the row's
 *  delete action is a plain button that appears once the row is tapped. Both paths end in the
 *  same `activity.row.<merchant>.delete` testID the e2e suite expects. */
export default function Activity() {
  const { store, deleteEntry, undoDelete, canUndo, lastDeletedLabel } = useAppState();
  const [revealed, setRevealed] = useState<string | null>(null);
  // An opening balance is bookkeeping, not something you did; it never shows up as "activity".
  const entries = store
    .entries()
    .filter((e) => e.kind !== 'opening')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  // A just-deleted entry can leave the list empty, but the undo toast still needs to show, so
  // "empty" is its own block inside the scroll view rather than an early return.
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {entries.length === 0 ? (
        <View testID="activity.empty" style={styles.empty}>
          <Text style={styles.emptyText}>No activity yet.</Text>
        </View>
      ) : (
        entries.map((e) => {
          const label = e.merchant ?? e.kind;
          const rowId = `activity.row.${label}`;
          return (
            <View key={e.id}>
              <ListRow
                testID={rowId}
                title={label}
                subtitle={e.occurredAt}
                trailing={formatSigned(e.money)}
                onPress={() => setRevealed((r) => (r === e.id ? null : e.id))}
              />
              {revealed === e.id ? (
                <Pressable testID={`${rowId}.delete`} onPress={() => deleteEntry(e.id)} style={styles.deleteButton}>
                  <Text style={styles.deleteLabel}>Delete</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })
      )}
      {canUndo ? (
        <View style={styles.undoToast}>
          <Text style={styles.undoLabel}>{lastDeletedLabel} deleted</Text>
          <Pressable testID="toast.undo" onPress={undoDelete}>
            <Text style={styles.undoAction}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background },
  content: { paddingVertical: spacing.sm },
  empty: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.light.background },
  emptyText: { ...typeScale.body, color: colors.light.textSecondary },
  deleteButton: { backgroundColor: colors.light.danger, marginHorizontal: spacing.md, borderRadius: 8, padding: spacing.sm, alignItems: 'center' as const },
  deleteLabel: { color: '#FFFFFF', fontWeight: '600' as const },
  undoToast: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    margin: spacing.md,
    backgroundColor: colors.dark.surface,
    borderRadius: 8,
    padding: spacing.sm,
  },
  undoLabel: { color: colors.dark.textPrimary },
  undoAction: { color: colors.dark.accent, fontWeight: '600' as const },
};
